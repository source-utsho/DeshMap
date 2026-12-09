// What is new for each followed item since the device last looked (docs/SPEC.md §9, /following).
// A read: the list arrives in the body (it lives on the device) and is not stored. POST only
// because the list does not fit in an address; same-origin like every POST.

import type { UpdatesResponse } from '@/lib/follow/api';
import { updatesSchema } from '@/lib/follow/schemas';
import { followUpdates } from '@/lib/follow/updates';
import { clientIp, ipKey, json, readJson, requireSameOrigin, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';

export const dynamic = 'force-dynamic';

/** Each opening of /following is one request; a page left open refreshes when it comes back online. */
const LIMIT = { bucket: 'follow:updates:ip', limit: 120, windowSec: 600 };

export async function POST(request: Request): Promise<Response> {
  const refused = requireSameOrigin(request);
  if (refused) return refused;
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  // 200 items with up to 300 seen ids each would be ~800 KB; real lists are a few KB.
  const body = await readJson(request, updatesSchema, 256 * 1024);
  if (!body.ok) return body.response;
  const updates: UpdatesResponse = await followUpdates(body.data.items);
  return json(updates, { cache: 'private, no-store' });
}
