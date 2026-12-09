// GET /api/v1/ocds/releases[?limit=…≤100][&cursor=…] — every work with an e-GP record as OCDS 1.1
// releases, a release package per page in work id order; `links.next` is the next page. For all of
// them at once, the nightly bulk file (/data/download) is far kinder to everyone.

import type { NextRequest } from 'next/server';
import { badRequest } from '@/lib/http';
import { buildPackage } from '@/lib/ocds/release';
import { listOcdsWorkIds } from '@/lib/ocds/source';
import { nextUrl } from '../../_lib/answers';
import { api, linkNext, ok, preflight } from '../../_lib/http';
import { dataBuiltAt, releasesOf } from '../../_lib/ocds';
import { decodeApiCursor, encodeApiCursor, parseLimit } from '../../_lib/query';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest): Promise<Response> {
  return api(request, async ({ url, origin }) => {
    const params = url.searchParams;
    const limit = parseLimit(params, 20, 100);
    if (!limit.ok) return badRequest(limit.detail);
    const cursor = decodeApiCursor(params.get('cursor'), 'ocds');
    if (!cursor.ok) return badRequest(cursor.detail);
    if (cursor.value?.c && !/^\d{1,16}$/.test(cursor.value.c)) return badRequest('cursor is not one this list gave out: start again without it.');

    const ids = await listOcdsWorkIds(cursor.value?.c ?? null, limit.value);
    const releases = await releasesOf(ids);
    const keep = new URLSearchParams();
    if (params.get('limit')) keep.set('limit', String(limit.value));
    const nextCursor = ids.length === limit.value ? encodeApiCursor({ k: 'ocds', s: 0, c: ids[ids.length - 1] }) : null;
    const next = nextUrl(origin, '/api/v1/ocds/releases', keep, nextCursor);
    const self = `${origin}/api/v1/ocds/releases${url.search}`;
    const pkg = buildPackage(releases, { origin, uri: self, publishedDate: await dataBuiltAt() }, next);
    return ok(pkg, linkNext(next));
  });
}
