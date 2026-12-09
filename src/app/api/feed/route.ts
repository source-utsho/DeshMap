// The next page of any list of work cards (src/lib/data/feed-source.ts says the query). Used by
// the client list's infinite scroll; read-only, same data as the pages. Not the public API
// (/api/v1, the open-data session's): its shape may change with the UI.

import type { NextRequest } from 'next/server';
import { parseFeedQuery } from '@/lib/data/feed-source';
import { getFeedPage, getWorksByFirm, getWorksByOffice } from '@/lib/data';
import { badRequest, clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';

export const dynamic = 'force-dynamic';

/** Generous: a person scrolling fast loads a page every second or two. */
const LIMIT = { bucket: 'feed:ip', limit: 600, windowSec: 600 };

export async function GET(request: NextRequest): Promise<Response> {
  const parsed = parseFeedQuery(request.nextUrl.searchParams);
  if (!parsed.ok) return badRequest('Not a feed query.', { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) });

  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  const { source, cursor, limit: size } = parsed.query;
  const page =
    source.kind === 'place'
      ? await getFeedPage(source.placeId, source.section, { filters: source.filters, cursor, limit: size })
      : source.kind === 'firm'
        ? await getWorksByFirm(source.firmId, { cursor, limit: size })
        : await getWorksByOffice(source.officeId, { cursor, limit: size });
  if (!page) return notFound('No such place, or the place has no such section.');
  // Private: while the preview gate is on, a shared cache must not hand pages to people without the key.
  return json(page, { cache: 'private, max-age=60' });
}
