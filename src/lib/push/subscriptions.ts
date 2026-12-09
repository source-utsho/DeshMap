// Web Push subscriptions (app.push_subscription, db/migrations/150_follow_push.sql). Takes the
// database as an argument: used by the routes in src/app/api/push, the worker and the tests.

import type { ISql } from 'postgres';
import { z } from 'zod';
import type { Lang } from '../i18n/lang';
import { isAllowedPushEndpoint } from './endpoint';
import type { PushTarget } from './send';

/** PushSubscription.toJSON() as the browser sends it; the keys are URL-safe base64. */
export const subscriptionSchema = z.object({
  endpoint: z.string().max(1024).refine((v) => isAllowedPushEndpoint(v), 'not a push service address'),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}=*$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{16,32}=*$/),
  }),
});
export type BrowserSubscription = z.infer<typeof subscriptionSchema>;

/** One browser keeps one subscription; a few are allowed per identity for the moment a browser replaces its own. */
const MAX_PER_IDENTITY = 3;

export interface StoredSubscription extends PushTarget {
  subscriptionId: string;
  identityId: string;
  lang: Lang;
  failures: number;
}

/** Saves (or moves to this identity, and refreshes) a subscription. The oldest beyond the cap go. */
export async function saveSubscription(db: ISql, identityId: string, sub: BrowserSubscription, lang: Lang): Promise<void> {
  await db`
    insert into app.push_subscription (endpoint, p256dh, auth, identity_id, lang)
    values (${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth}, ${identityId}, ${lang})
    on conflict (endpoint) do update
       set p256dh = excluded.p256dh, auth = excluded.auth, identity_id = excluded.identity_id,
           lang = excluded.lang, updated_at = now(), failures = 0`;
  await db`
    delete from app.push_subscription where identity_id = ${identityId} and subscription_id not in (
      select subscription_id from app.push_subscription where identity_id = ${identityId}
       order by updated_at desc, subscription_id desc limit ${MAX_PER_IDENTITY})`;
}

/** Forgets one subscription of this identity. True when there was one. */
export async function removeSubscription(db: ISql, identityId: string, endpoint: string): Promise<boolean> {
  const result = await db`delete from app.push_subscription where identity_id = ${identityId} and endpoint = ${endpoint}`;
  return result.count > 0;
}

export async function subscriptionsOf(db: ISql, identityId: string): Promise<StoredSubscription[]> {
  const rows = await db<{ subscription_id: string; identity_id: string; endpoint: string; p256dh: string; auth: string; lang: string; failures: number }[]>`
    select subscription_id::text as subscription_id, identity_id, endpoint, p256dh, auth, lang, failures
      from app.push_subscription where identity_id = ${identityId} order by updated_at desc`;
  return rows.map(toStored);
}

export function toStored(r: { subscription_id: string; identity_id: string; endpoint: string; p256dh: string; auth: string; lang: string; failures: number }): StoredSubscription {
  return {
    subscriptionId: r.subscription_id,
    identityId: r.identity_id,
    endpoint: r.endpoint,
    p256dh: r.p256dh,
    auth: r.auth,
    lang: r.lang === 'en' ? 'en' : 'bn',
    failures: Number(r.failures),
  };
}

/** After 10 failed sends in a row (and no success between) a subscription is given up. */
export const MAX_FAILURES = 10;

/** Records how a send went: a success clears the failures, a "gone" or the tenth failure deletes it. */
export async function recordSend(db: ISql, subscriptionId: string, outcome: { ok: boolean; gone?: boolean }): Promise<'kept' | 'deleted'> {
  if (outcome.ok) {
    await db`update app.push_subscription set last_sent_at = now(), failures = 0 where subscription_id = ${subscriptionId}::bigint`;
    return 'kept';
  }
  if (outcome.gone) {
    await db`delete from app.push_subscription where subscription_id = ${subscriptionId}::bigint`;
    return 'deleted';
  }
  const [row] = await db<{ failures: number }[]>`
    update app.push_subscription set failures = failures + 1 where subscription_id = ${subscriptionId}::bigint returning failures`;
  if (row && Number(row.failures) >= MAX_FAILURES) {
    await db`delete from app.push_subscription where subscription_id = ${subscriptionId}::bigint`;
    return 'deleted';
  }
  return 'kept';
}
