// Web Push for followed items (docs/SPEC.md §9).
//
//   GET     → { enabled, publicKey, subscribed }   the VAPID public key the browser subscribes with
//   POST    { subscription, lang?, ops?, replaces? } stores this browser's subscription (and its list)
//   DELETE  { endpoint? }                           forgets it; with no alerts left and no account,
//                                                   the device's list on the server is deleted too
//
// Push is off (503 for POST) while VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set.

import { z } from 'zod';
import { sql } from '@/lib/db';
import type { PushConfigResponse } from '@/lib/follow/api';
import { followOwner } from '@/lib/follow/owner';
import { followOpSchema } from '@/lib/follow/schemas';
import { applyFollowOps, clearDeviceFollows } from '@/lib/follow/store';
import { MAX_FOLLOWS } from '@/lib/follow/types';
import { clientIp, forbidden, ipKey, json, problem, readJson, requireSameOrigin, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { currentIdentity, identityOrRefusal } from '@/lib/identity';
import { vapidConfig } from '@/lib/push/config';
import { removeSubscription, saveSubscription, subscriptionSchema } from '@/lib/push/subscriptions';

export const dynamic = 'force-dynamic';

const LIMIT = { bucket: 'push:ip', limit: 30, windowSec: 3600 };

const subscribeSchema = z.object({
  subscription: subscriptionSchema,
  // Absent when the service worker renews a subscription the browser replaced (public/sw.js
  // "pushsubscriptionchange"): the language of the one it `replaces` is kept.
  lang: z.enum(['bn', 'en']).optional(),
  replaces: z.string().max(1024).optional(),
  // The whole list as adds, and the removes still waiting.
  ops: z.array(followOpSchema).max(MAX_FOLLOWS * 2).optional(),
});

/** Without an endpoint: every subscription of this device (the browser lost its own, e.g. permission withdrawn). */
const unsubscribeSchema = z.object({ endpoint: z.string().max(1024).optional() });

export async function GET(): Promise<Response> {
  const vapid = vapidConfig();
  const identity = vapid ? await currentIdentity() : null;
  let subscribed = false;
  if (identity) {
    const [row] = await sql<{ n: number }[]>`select count(*)::int as n from app.push_subscription where identity_id = ${identity.identityId}`;
    subscribed = row.n > 0;
  }
  return json({ enabled: vapid !== null, publicKey: vapid?.publicKey ?? null, subscribed } satisfies PushConfigResponse);
}

async function guard(request: Request): Promise<Response | null> {
  const refused = requireSameOrigin(request);
  if (refused) return refused;
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  return limit.allowed ? null : tooManyRequests(limit.retryAfterSec);
}

export async function POST(request: Request): Promise<Response> {
  const stop = await guard(request);
  if (stop) return stop;
  if (!vapidConfig()) return problem(503, 'push_disabled', 'Alerts are not available', 'Push notifications are not configured on this server.');
  const body = await readJson(request, subscribeSchema, 64 * 1024);
  if (!body.ok) return body.response;

  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;
  if (identity.blocked) return forbidden('This device may not change anything.');
  let lang = body.data.lang;
  if (body.data.replaces && body.data.replaces !== body.data.subscription.endpoint) {
    const [old] = await sql<{ lang: 'bn' | 'en' }[]>`
      delete from app.push_subscription where identity_id = ${identity.identityId} and endpoint = ${body.data.replaces} returning lang`;
    lang ??= old?.lang;
  }
  await saveSubscription(sql, identity.identityId, body.data.subscription, lang ?? 'bn');
  const result = body.data.ops?.length ? await applyFollowOps(sql, await followOwner(identity), body.data.ops) : null;
  return json({ ok: true, items: result?.items ?? null, refused: result?.refused ?? 0 });
}

export async function DELETE(request: Request): Promise<Response> {
  const stop = await guard(request);
  if (stop) return stop;
  const body = await readJson(request, unsubscribeSchema, 4 * 1024);
  if (!body.ok) return body.response;
  const identity = await currentIdentity();
  if (!identity) return json({ ok: true, cleared: false });

  if (body.data.endpoint) await removeSubscription(sql, identity.identityId, body.data.endpoint);
  else await sql`delete from app.push_subscription where identity_id = ${identity.identityId}`;
  const owner = await followOwner(identity);
  const [left] = await sql<{ n: number }[]>`select count(*)::int as n from app.push_subscription where identity_id = ${identity.identityId}`;
  // The list was on the server only to send alerts: with none left, and nobody signed in, it goes.
  const cleared = left.n === 0 && owner.accountId === null;
  if (cleared) await clearDeviceFollows(sql, identity.identityId);
  return json({ ok: true, cleared });
}
