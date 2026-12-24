// The follows a device keeps on the server (docs/SPEC.md §9): only while alerts are on, or once
// accounts exist, while signed in. A visitor's list otherwise never leaves the device
// (src/lib/follow/device.ts).
//
//   GET   → { items, alerts, account }       read-only: never creates an identity
//   POST  { ops: [{ op, kind, id, at }] }   → { items, refused }   the device's changes, in order

import { sql } from '@/lib/db';
import type { FollowListResponse, FollowOpsResponse } from '@/lib/follow/api';
import { followOwner } from '@/lib/follow/owner';
import { followOpsSchema } from '@/lib/follow/schemas';
import { applyFollowOps, listFollows } from '@/lib/follow/store';
import { clientIp, forbidden, ipKey, json, readJson, requireSameOrigin, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { currentIdentity, identityOrRefusal } from '@/lib/identity';

export const dynamic = 'force-dynamic';

/** A person following and unfollowing quickly, or a device catching up after a day offline. */
const LIMIT = { bucket: 'follow:ip', limit: 300, windowSec: 600 };

export async function GET(): Promise<Response> {
  const identity = await currentIdentity();
  if (!identity) return json({ items: [], alerts: false, account: false } satisfies FollowListResponse);
  const owner = await followOwner(identity);
  const [items, [sub]] = await Promise.all([
    listFollows(sql, owner),
    sql<{ n: number }[]>`select count(*)::int as n from app.push_subscription where identity_id = ${identity.identityId}`,
  ]);
  return json({ items, alerts: sub.n > 0, account: owner.accountId !== null } satisfies FollowListResponse);
}

export async function POST(request: Request): Promise<Response> {
  const refused = requireSameOrigin(request);
  if (refused) return refused;
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  const body = await readJson(request, followOpsSchema, 64 * 1024);
  if (!body.ok) return body.response;

  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;
  if (identity.blocked) return forbidden('This device may not change anything.');
  // The member's own taps: an add of a place "here" follows makes it theirs (C9b; store.ts).
  const result = await applyFollowOps(sql, await followOwner(identity), body.data.ops, { byHand: true });
  return json({ items: result.items, refused: result.refused } satisfies FollowOpsResponse);
}
