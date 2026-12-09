// POST → sends this device a test notification now, so a person can see that alerts arrive
// (/following, "Send a test"). A few per hour per device.

import { sql } from '@/lib/db';
import { clientIp, forbidden, ipKey, json, notFound, problem, requireSameOrigin, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { currentIdentity } from '@/lib/identity';
import { vapidConfig } from '@/lib/push/config';
import { testMessage } from '@/lib/push/digest';
import { sendPush } from '@/lib/push/send';
import { recordSend, subscriptionsOf } from '@/lib/push/subscriptions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const refused = requireSameOrigin(request);
  if (refused) return refused;
  const vapid = vapidConfig();
  if (!vapid) return problem(503, 'push_disabled', 'Alerts are not available', 'Push notifications are not configured on this server.');
  const ipLimit = await rateLimit({ bucket: 'push:test:ip', key: ipKey(clientIp(request.headers)), limit: 20, windowSec: 3600 });
  if (!ipLimit.allowed) return tooManyRequests(ipLimit.retryAfterSec);
  const identity = await currentIdentity();
  if (!identity) return notFound('This device has no alerts.');
  if (identity.blocked) return forbidden('This device may not change anything.');
  const limit = await rateLimit({ bucket: 'push:test:identity', key: identity.identityId, limit: 5, windowSec: 3600 });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  const subs = await subscriptionsOf(sql, identity.identityId);
  if (subs.length === 0) return notFound('This device has no alerts.');
  let delivered = 0;
  for (const sub of subs) {
    const outcome = await sendPush(sub, testMessage(sub.lang), vapid, { ttl: 600 });
    await recordSend(sql, sub.subscriptionId, outcome);
    if (outcome.ok) delivered++;
  }
  return delivered > 0 ? json({ ok: true }) : problem(502, 'push_failed', 'The push service did not take the message');
}
