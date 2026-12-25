// Alerts for followed items (docs/SPEC.md §9), run by the worker after each refresh of `pub`:
//
//   1. Which targets to watch: every place, work and firm followed by a device with alerts on.
//   2. For each, what is new since the last run: new open tenders in a place, a work's change of
//      stage, new contracts of a firm. The first look at a target only remembers it (nothing old is
//      news), and so does a look after a long gap (the worker was down: no flood afterwards).
//   3. One digest per follower and item: the events after their last digest, at most one in any 24
//      hours (and one per Dhaka day, enforced by a unique index in app.push_log).
//
// Office follows (network step 1) are skipped: push for offices is out of that step (its SPEC §6),
// and app.watch_target, follow_event and push_log still allow only the three kinds below.
//
// `app` and `pub` are passed separately: one database in production, but the tests keep their
// writes in deshmap_test while reading the live pub. No query joins the two schemas.

import type { ISql, Sql } from 'postgres';
import type { FollowKind } from '../../src/lib/follow/types';
import { dhakaToday, firmsNow, openTendersOf, placesNow, recentContractsOf, worksNow, type WatchedFirm, type WatchedPlace, type WatchedWork } from '../../src/lib/follow/watch';
import type { VapidConfig } from '../../src/lib/push/config';
import { buildDigest, type AlertEvent, type DigestTarget, type PushMessage } from '../../src/lib/push/digest';
import { sendPush, type PushTarget, type SendOutcome } from '../../src/lib/push/send';
import { recordSend, toStored } from '../../src/lib/push/subscriptions';

export interface AlertsDeps {
  app: Sql;
  pub: ISql;
  vapid: VapidConfig;
  now?: Date;
  send?: (target: PushTarget, message: PushMessage, vapid: VapidConfig) => Promise<SendOutcome>;
}

export interface AlertsReport {
  targets: number;
  baselined: number;
  events: number;
  digests: number;
  sent: number;
  failed: number;
  gone: number;
  /** Digests waiting because the follower had one for that item in the last 24 hours. */
  waiting: number;
}

const DAY_MS = 86_400_000;
/** A target not looked at for this long is looked at afresh: what piled up meanwhile is not news. */
export const STALE_AFTER_MS = 7 * DAY_MS;
/** At most this many events per target and run: a flood is still one digest, but the table stays small. */
const MAX_EVENTS_PER_RUN = 50;

/** The kinds of follow the worker watches and sends alerts for. */
export const ALERT_KINDS = ['place', 'work', 'firm'] as const satisfies readonly FollowKind[];
export type AlertKind = (typeof ALERT_KINDS)[number];

function isAlertKind(kind: string): kind is AlertKind {
  return (ALERT_KINDS as readonly string[]).includes(kind);
}

/** The targets to look at: each followed item of an alert kind once, in the order first seen. */
export function alertTargets(follows: readonly { kind: string; target_id: string }[]): { kind: AlertKind; targetId: string }[] {
  const targets = new Map<string, { kind: AlertKind; targetId: string }>();
  for (const f of follows) {
    if (!isAlertKind(f.kind)) continue;
    const key = `${f.kind}:${f.target_id}`;
    if (!targets.has(key)) targets.set(key, { kind: f.kind, targetId: f.target_id });
  }
  return [...targets.values()];
}

/**
 * Each follower of a target with alerts on, and since when they follow it. A device's own follows
 * (no account) go to that device. An account's follows go to every device with alerts on that is
 * signed in to the account at `now` (a live app.session on it), and to no other: the device a follow
 * row was written on may have signed out since, or been sold or shared (network step 2, C16 A2).
 * A follow "Keep my area where I am" made (`auto`) sends nothing at all, on any device: its digests
 * would tell whoever holds the phone where the member is now. A member who also follows that place
 * by hand has a row that is not `auto` (an add by hand clears the mark), so that follow does send.
 */
function followers(app: ISql, now: Date) {
  return app<{ identity_id: string; kind: string; target_id: string; followed_at: Date }[]>`
    select identity_id, kind, target_id, min(created_at) as followed_at from (
      select s.identity_id, f.kind, f.target_id, f.created_at
        from app.follow f join app.push_subscription s on s.identity_id = f.identity_id
       where f.account_id is null
      union all
      select s.identity_id, f.kind, f.target_id, f.created_at
        from app.follow f
        join app.session ses on ses.account_id = f.account_id and ses.expires_at > ${now}
        join app.push_subscription s on s.identity_id = ses.identity_id
       where f.account_id is not null and not f.auto
    ) x where kind = any(${[...ALERT_KINDS]}::text[]) group by identity_id, kind, target_id`;
}

export interface Current {
  places: Map<string, WatchedPlace>;
  firms: Map<string, WatchedFirm>;
  works: Map<string, WatchedWork>;
}

interface NewItem {
  itemId: string;
  detail: AlertEvent['detail'];
}

/** What a place or firm shows now, oldest first (so event ids rise in the order things happened). */
async function currentItems(pub: ISql, kind: 'place' | 'firm', target: WatchedPlace | WatchedFirm, now: Date): Promise<NewItem[]> {
  if (kind === 'place') {
    const open = await openTendersOf(pub, target as WatchedPlace, now);
    return open.reverse().map((o) => ({ itemId: o.itemId, detail: { headlineBn: o.headlineBn, headlineEn: o.headlineEn, closesAt: o.closesAt, recordId: o.itemId } }));
  }
  const contracts = await recentContractsOf(pub, (target as WatchedFirm).firmId, now);
  return contracts.reverse().map((c) => ({ itemId: c.itemId, detail: { headlineBn: c.headlineBn, headlineEn: c.headlineEn, signedAt: c.signedAt, valueTaka: c.valueTaka, recordId: c.itemId } }));
}

/** Looks at one target; returns how many events it found (null: only remembered it). */
async function checkTarget(deps: Required<Pick<AlertsDeps, 'app' | 'pub'>>, kind: AlertKind, targetId: string, current: Current, now: Date): Promise<number | null | 'missing'> {
  const { app, pub } = deps;
  // Read pub before the transaction: nothing in app waits on it.
  let items: NewItem[] | null = null;
  let work: WatchedWork | undefined;
  if (kind === 'work') {
    work = current.works.get(targetId);
    if (!work) return 'missing';
  } else {
    const target = kind === 'place' ? current.places.get(targetId) : current.firms.get(targetId);
    if (!target) return 'missing';
    items = await currentItems(pub, kind, target, now);
  }

  return app.begin(async (tx) => {
    const [state] = await tx<{ stage: string | null; checked_at: Date }[]>`
      select stage, checked_at from app.watch_target where kind = ${kind} and target_id = ${targetId} for update`;
    const fresh = !state || now.getTime() - state.checked_at.getTime() > STALE_AFTER_MS;
    if (fresh) {
      await tx`delete from app.watch_target where kind = ${kind} and target_id = ${targetId}`;
      await tx`insert into app.watch_target (kind, target_id, stage, first_checked_at, checked_at)
               values (${kind}, ${targetId}, ${work?.stage ?? null}, ${now}, ${now})`;
      if (items?.length) {
        await tx`insert into app.watch_seen (kind, target_id, item_id, seen_at)
                 select ${kind}::text, ${targetId}::text, unnest(${items.map((i) => i.itemId)}::text[]), ${now}::timestamptz
                 on conflict do nothing`;
      }
      return null;
    }

    let events = 0;
    if (work) {
      if (state.stage !== work.stage) {
        await tx`insert into app.follow_event (kind, target_id, event, item_id, detail, created_at)
                 values (${kind}, ${targetId}, 'stage_change', ${work.recordId},
                         ${tx.json({ from: state.stage, to: work.stage, recordId: work.recordId, headlineBn: work.headlineBn, headlineEn: work.headlineEn })}, ${now})`;
        events = 1;
      }
      await tx`update app.watch_target set stage = ${work.stage}, checked_at = ${now} where kind = ${kind} and target_id = ${targetId}`;
      return events;
    }

    const ids = items!.map((i) => i.itemId);
    const known = new Set(
      (await tx<{ item_id: string }[]>`select item_id from app.watch_seen where kind = ${kind} and target_id = ${targetId} and item_id = any(${ids}::text[])`).map(
        (r) => r.item_id,
      ),
    );
    const news = items!.filter((i) => !known.has(i.itemId)).slice(-MAX_EVENTS_PER_RUN);
    for (const item of news) {
      await tx`insert into app.follow_event (kind, target_id, event, item_id, detail, created_at)
               values (${kind}, ${targetId}, ${kind === 'place' ? 'new_tender' : 'new_contract'}, ${item.itemId}, ${tx.json(item.detail)}, ${now})`;
    }
    // Everything shown now is seen now; what drops out ages and is pruned (worker/jobs/housekeeping.ts).
    if (ids.length) {
      await tx`insert into app.watch_seen (kind, target_id, item_id, seen_at)
               select ${kind}::text, ${targetId}::text, unnest(${ids}::text[]), ${now}::timestamptz
               on conflict (kind, target_id, item_id) do update set seen_at = excluded.seen_at`;
    }
    await tx`update app.watch_target set checked_at = ${now} where kind = ${kind} and target_id = ${targetId}`;
    return news.length;
  });
}

/** How the digest names a followed item; null for one that is gone, or of a kind without alerts. */
export function digestTarget(kind: FollowKind, targetId: string, current: Current): DigestTarget | null {
  if (!isAlertKind(kind)) return null;
  if (kind === 'place') {
    const p = current.places.get(targetId);
    return p ? { kind, targetId, tier: p.tier, nameBn: p.nameBn, nameEn: p.nameEn, path: `/place/${p.slug || encodeURIComponent(p.placeId)}?stage=tender_open` } : null;
  }
  if (kind === 'firm') {
    const f = current.firms.get(targetId);
    return f ? { kind, targetId, nameBn: f.name, nameEn: f.name, path: `/firm/${f.firmId}` } : null;
  }
  const w = current.works.get(targetId);
  return w ? { kind, targetId, nameBn: w.headlineBn ?? w.headlineEn ?? '', nameEn: w.headlineEn ?? w.headlineBn ?? '', path: `/w/${encodeURIComponent(w.recordId)}` } : null;
}

export async function runAlerts(deps: AlertsDeps): Promise<AlertsReport> {
  const { app, pub, vapid } = deps;
  const now = deps.now ?? new Date();
  const send = deps.send ?? sendPush;
  const report: AlertsReport = { targets: 0, baselined: 0, events: 0, digests: 0, sent: 0, failed: 0, gone: 0, waiting: 0 };

  // A digest claimed by a run that died before it could say how it went: let it be tried again.
  await app`update app.push_log set status = 'failed' where status = 'sending' and sent_at < ${new Date(now.getTime() - 3_600_000)}`;

  // 1. What to watch.
  const list = alertTargets(await followers(app, now));
  report.targets = list.length;

  const idsOf = (kind: AlertKind) => list.filter((t) => t.kind === kind).map((t) => t.targetId);
  const current: Current = {
    places: await placesNow(pub, idsOf('place')),
    firms: await firmsNow(pub, idsOf('firm')),
    works: await worksNow(pub, idsOf('work'), dhakaToday(now)),
  };

  // 2. What is new.
  for (const t of list) {
    const found = await checkTarget({ app, pub }, t.kind, t.targetId, current, now);
    if (found === null) report.baselined++;
    else if (typeof found === 'number') report.events += found;
  }
  // Targets nobody with alerts follows any more are forgotten (their seen items go with them): the
  // same two kinds of follower as followers() above.
  await app`delete from app.watch_target w where not exists (
              select 1 from app.follow f join app.push_subscription s on s.identity_id = f.identity_id
               where f.account_id is null and f.kind = w.kind and f.target_id = w.target_id)
            and not exists (
              select 1 from app.follow f
                join app.session ses on ses.account_id = f.account_id and ses.expires_at > ${now}
                join app.push_subscription s on s.identity_id = ses.identity_id
               where f.account_id is not null and not f.auto and f.kind = w.kind and f.target_id = w.target_id)`;

  // 3. Digests.
  const due = await app<{ identity_id: string; kind: FollowKind; target_id: string; followed_at: Date; last_event: string | null; last_at: Date | null; max_event: string }[]>`
    with follower as (${followers(app, now)})
    select fo.identity_id, fo.kind, fo.target_id, fo.followed_at, l.last_event::text as last_event, l.last_at, e.max_event::text as max_event
      from follower fo
      left join lateral (
        select max(p.last_event_id) filter (where p.status = 'sent') as last_event,
               max(p.sent_at) filter (where p.status in ('sent', 'sending')) as last_at
          from app.push_log p where p.identity_id = fo.identity_id and p.kind = fo.kind and p.target_id = fo.target_id) l on true
      join lateral (
        select max(ev.event_id) as max_event from app.follow_event ev
         where ev.kind = fo.kind and ev.target_id = fo.target_id
           and ev.event_id > coalesce(l.last_event, 0) and ev.created_at >= fo.followed_at) e on e.max_event is not null
     order by fo.identity_id, fo.kind, fo.target_id`;

  for (const d of due) {
    if (d.last_at && now.getTime() - d.last_at.getTime() < DAY_MS) {
      report.waiting++;
      continue;
    }
    const target = digestTarget(d.kind, d.target_id, current);
    if (!target) continue;
    const events = await app<{ event: AlertEvent['event']; item_id: string; detail: AlertEvent['detail'] }[]>`
      select event, item_id, detail from app.follow_event
       where kind = ${d.kind} and target_id = ${d.target_id} and event_id > ${d.last_event ?? '0'}::bigint
         and event_id <= ${d.max_event}::bigint and created_at >= ${d.followed_at}
       order by event_id`;
    const alertEvents: AlertEvent[] = events.map((e) => ({ event: e.event, itemId: e.item_id, detail: e.detail }));
    const subs = (
      await app<{ subscription_id: string; identity_id: string; endpoint: string; p256dh: string; auth: string; lang: string; failures: number }[]>`
        select subscription_id::text as subscription_id, identity_id, endpoint, p256dh, auth, lang, failures
          from app.push_subscription where identity_id = ${d.identity_id}`
    ).map(toStored);
    const messages = subs.map((s) => ({ sub: s, message: buildDigest(target, alertEvents, s.lang) })).filter((m) => m.message !== null);
    if (messages.length === 0) continue;

    // Claim the day's digest for this follower and item before anything is sent.
    const [claim] = await app<{ push_id: string }[]>`
      insert into app.push_log (identity_id, kind, target_id, last_event_id, n_events, sent_at, sent_day, status)
      values (${d.identity_id}, ${d.kind}, ${d.target_id}, ${d.max_event}::bigint, ${alertEvents.length}, ${now}, ${dhakaToday(now)}::date, 'sending')
      on conflict do nothing
      returning push_id::text as push_id`;
    if (!claim) {
      report.waiting++;
      continue;
    }
    report.digests++;

    let delivered = 0;
    let gone = 0;
    let lastStatus: number | null = null;
    for (const { sub, message } of messages) {
      const outcome = await send(sub, message!, vapid);
      lastStatus = outcome.status;
      await recordSend(app, sub.subscriptionId, outcome);
      if (outcome.ok) delivered++;
      else if (outcome.gone) gone++;
    }
    const status = delivered > 0 ? 'sent' : gone === messages.length ? 'gone' : 'failed';
    await app`update app.push_log set status = ${status}, http_status = ${lastStatus} where push_id = ${claim.push_id}::bigint`;
    if (status === 'sent') report.sent++;
    else if (status === 'gone') report.gone++;
    else report.failed++;
  }
  return report;
}
