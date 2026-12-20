// The browsers that get the moderators' daily queue alert (app.admin_push, migration 151), and the
// send itself (worker job queue-alert, src/lib/push/admin-alert.ts for when and what). Takes the
// database as an argument: the route src/app/api/admin/push, the worker and the tests use it. Not
// 'server-only': the worker runs under plain Node.

import type { ISql } from 'postgres';
import type { Lang } from '../i18n/lang';
import { queueAlertMessage } from './admin-alert';
import type { VapidConfig } from './config';
import type { PushMessage } from './digest';
import { sendPush, type PushTarget, type SendOutcome } from './send';
import { MAX_FAILURES, type BrowserSubscription } from './subscriptions';

/** Saves (or refreshes) this browser's subscription for the queue alert. */
export async function saveAdminPush(db: ISql, sub: BrowserSubscription, lang: Lang, label: string): Promise<void> {
  await db`
    insert into app.admin_push (endpoint, p256dh, auth, lang, label)
    values (${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth}, ${lang}, ${label})
    on conflict (endpoint) do update
       set p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, label = excluded.label,
           updated_at = now(), failures = 0`;
}

/** Stops the alert for this browser. Its push subscription itself stays: follow alerts may use it. */
export async function removeAdminPush(db: ISql, endpoint: string): Promise<boolean> {
  const result = await db`delete from app.admin_push where endpoint = ${endpoint}`;
  return result.count > 0;
}

export async function hasAdminPush(db: ISql, endpoint: string): Promise<boolean> {
  const [row] = await db<{ n: number }[]>`select count(*)::int as n from app.admin_push where endpoint = ${endpoint}`;
  return (row?.n ?? 0) > 0;
}

export interface QueueAlertReport {
  waiting: number;
  sent: number;
  failed: number;
  gone: number;
}

/**
 * Sends the queue alert to every switched-on browser, when anything waits. A success clears a
 * browser's failures; "gone" (the browser dropped the subscription) or the tenth failure in a row
 * deletes its row, as for follow alerts (src/lib/push/subscriptions.ts recordSend).
 */
export async function sendQueueAlert(deps: {
  db: ISql;
  vapid: VapidConfig;
  send?: (target: PushTarget, message: PushMessage, vapid: VapidConfig) => Promise<SendOutcome>;
}): Promise<QueueAlertReport> {
  const { db, vapid } = deps;
  const send = deps.send ?? ((target, message, v) => sendPush(target, message, v, { ttl: 12 * 3600 }));
  const [{ n: waiting }] = await db<{ n: number }[]>`select count(*)::int as n from app.contribution where status = 'pending'`;
  const report: QueueAlertReport = { waiting, sent: 0, failed: 0, gone: 0 };
  if (waiting === 0) return report;
  const targets = await db<{ admin_push_id: string; endpoint: string; p256dh: string; auth: string; lang: string }[]>`
    select admin_push_id::text as admin_push_id, endpoint, p256dh, auth, lang from app.admin_push order by admin_push_id`;
  for (const t of targets) {
    const outcome = await send({ endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth }, queueAlertMessage(waiting, t.lang === 'en' ? 'en' : 'bn'), vapid);
    if (outcome.ok) {
      report.sent += 1;
      await db`update app.admin_push set last_sent_at = now(), failures = 0 where admin_push_id = ${t.admin_push_id}::bigint`;
    } else if (outcome.gone) {
      report.gone += 1;
      await db`delete from app.admin_push where admin_push_id = ${t.admin_push_id}::bigint`;
    } else {
      report.failed += 1;
      await db`
        delete from app.admin_push where admin_push_id = ${t.admin_push_id}::bigint and failures + 1 >= ${MAX_FAILURES}`;
      await db`update app.admin_push set failures = failures + 1 where admin_push_id = ${t.admin_push_id}::bigint`;
    }
  }
  return report;
}
