// The worker's jobs (worker/index.ts runs them). A job says when it is due and does its work;
// another feature adds its job here (the AI text queue, image processing, …).

import type { Sql } from 'postgres';
import { pruneSessions } from '../../src/lib/auth/session';
import { backupHealth, backupLogLine, lastGoodBackup } from '../../src/lib/backup/status';
import { purgeMedia } from '../../src/lib/contrib/media';
import { pruneIdentities } from '../../src/lib/identity';
import { sendQueueAlert } from '../../src/lib/push/admin';
import { dhakaDay, queueAlertDue } from '../../src/lib/push/admin-alert';
import { vapidConfig } from '../../src/lib/push/config';
import { runAlerts } from './alerts';
import { runHousekeeping } from './housekeeping';

export interface JobContext {
  sql: Sql;
  now: Date;
  /** Bookkeeping kept between runs (app.job_state). */
  getState(key: string): Promise<string | null>;
  setState(key: string, value: string): Promise<void>;
}

export interface Job {
  name: string;
  /** Whether to run now; `force` (worker --force) runs it anyway. */
  due(ctx: JobContext): Promise<boolean>;
  /** Does the work; returns one line for the log (no personal data). */
  run(ctx: JobContext): Promise<string>;
}

/**
 * When `pub` last changed: the nightly build (pub.build_info) or an hourly tender top-up
 * (pub.load_log). Alerts run once after each.
 */
export async function refreshMarker(sql: Sql): Promise<string> {
  const [row] = await sql<{ built: Date | null; loaded: Date | null }[]>`
    select (select max(built_at) from pub.build_info) as built, (select max(finished_at) from pub.load_log) as loaded`;
  return `${row.built?.toISOString() ?? '-'}|${row.loaded?.toISOString() ?? '-'}`;
}

const alerts: Job = {
  name: 'alerts',
  async due(ctx) {
    if (!vapidConfig()) return false;
    return (await refreshMarker(ctx.sql)) !== (await ctx.getState('alerts:refresh'));
  },
  async run(ctx) {
    const vapid = vapidConfig();
    if (!vapid) return 'push is off (no VAPID keys): nothing to do';
    // Read the marker first: a refresh that lands while this runs is caught by the next run.
    const marker = await refreshMarker(ctx.sql);
    const r = await runAlerts({ app: ctx.sql, pub: ctx.sql, vapid, now: ctx.now });
    await ctx.setState('alerts:refresh', marker);
    return `targets ${r.targets} (new ${r.baselined}), events ${r.events}, digests ${r.digests}: sent ${r.sent}, failed ${r.failed}, gone ${r.gone}, waiting ${r.waiting}`;
  },
};

const HOUR_MS = 3_600_000;

const housekeeping: Job = {
  name: 'housekeeping',
  async due(ctx) {
    const last = await ctx.getState('housekeeping:last');
    return !last || ctx.now.getTime() - Date.parse(last) >= HOUR_MS;
  },
  async run(ctx) {
    const r = await runHousekeeping(ctx.sql, ctx.now);
    await ctx.setState('housekeeping:last', ctx.now.toISOString());
    // Hourly in the worker's journal, so a backup that stopped is seen there as well as in /admin.
    const backup = await lastGoodBackup().then(
      (b) => backupLogLine(backupHealth(b, ctx.now)),
      (error: Error) => `BACKUP STATUS UNREADABLE: ${error.message}`,
    );
    return `pruned rate limits ${r.rateLimits}, events ${r.events}, push log ${r.pushLog}, seen items ${r.seen}; ${backup}`;
  },
};

/**
 * The contributions feature's housekeeping (docs/ARCHITECTURE.md "Contributions"): photo files of
 * uploads never sent and of items decided against (and the place stored in decided photos), ended
 * sign-in sessions and challenges, and device identities that never did anything (30 days unseen).
 */
const contributions: Job = {
  name: 'contributions',
  async due(ctx) {
    const last = await ctx.getState('contributions:last');
    return !last || ctx.now.getTime() - Date.parse(last) >= HOUR_MS;
  },
  async run(ctx) {
    const files = await purgeMedia(ctx.now, ctx.sql);
    const sessions = await pruneSessions(ctx.sql);
    const identities = await pruneIdentities(ctx.sql);
    await ctx.setState('contributions:last', ctx.now.toISOString());
    return `purged photo files ${files}, ended sessions and challenges ${sessions}, unused identities ${identities}`;
  },
};

/**
 * The moderators' daily queue alert (src/lib/push/admin-alert.ts): from 09:00 Dhaka, once a day, to
 * each browser switched on in /admin, when anything waits. A run that finds the queue empty does not
 * use up the day: the next round (a minute later) looks again, one count query each.
 */
const queueAlert: Job = {
  name: 'queue-alert',
  async due(ctx) {
    if (!vapidConfig()) return false;
    return queueAlertDue(ctx.now, await ctx.getState('queue-alert:day'));
  },
  async run(ctx) {
    const vapid = vapidConfig();
    if (!vapid) return 'push is off (no VAPID keys): nothing to do';
    const r = await sendQueueAlert({ db: ctx.sql, vapid });
    if (r.waiting === 0) return 'queue empty: nothing sent';
    await ctx.setState('queue-alert:day', dhakaDay(ctx.now));
    return `waiting ${r.waiting}: sent ${r.sent}, failed ${r.failed}, gone ${r.gone}`;
  },
};

export const JOBS: Job[] = [alerts, housekeeping, contributions, queueAlert];
