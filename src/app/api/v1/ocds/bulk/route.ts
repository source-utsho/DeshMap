// GET /api/v1/ocds/bulk — the nightly bulk file itself (gzipped JSON Lines, one OCDS release per
// line; scripts/export-ocds.ts writes it). People follow /data/download, which sends them here: a
// path under /api is one the service worker never stores (public/sw.js), so a phone does not try to
// keep half a gigabyte as a "page". Resumable (Range), with its checksum as the ETag.

import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import type { NextRequest } from 'next/server';
import { notFound, problem } from '@/lib/http';
import { downloadName, latestBulkFile, parseRange } from '@/lib/ocds/bulk';
import { api, preflight } from '../../_lib/http';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

async function answer(request: NextRequest, withBody: boolean): Promise<Response> {
  return api(request, async () => {
    const bulk = await latestBulkFile();
    if (!bulk) return notFound('The bulk file has not been written yet. It is made every night.');
    const { file, path, mtime } = bulk;
    const etag = `"${file.sha256}"`;
    const headers: Record<string, string> = {
      'content-type': 'application/gzip',
      'content-disposition': `attachment; filename="${downloadName(file)}"`,
      'accept-ranges': 'bytes',
      etag,
      'last-modified': mtime.toUTCString(),
      // The file changes once a night; a cache may keep it for an hour.
      'cache-control': process.env.DESHMAP_PREVIEW_KEY ? 'private, max-age=3600' : 'public, max-age=3600',
      'x-content-sha256': file.sha256,
    };
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });

    // A range is honoured only for the file it was started on.
    const ifRange = request.headers.get('if-range');
    const range = ifRange && ifRange !== etag ? null : parseRange(request.headers.get('range'), file.bytes);
    if (range === 'unsatisfiable') {
      return problem(416, 'range_not_satisfiable', 'Range not satisfiable', `The file has ${file.bytes} bytes.`, {}, { 'content-range': `bytes */${file.bytes}` });
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? file.bytes - 1;
    headers['content-length'] = String(end - start + 1);
    if (range) headers['content-range'] = `bytes ${start}-${end}/${file.bytes}`;
    const body = withBody ? (Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream<Uint8Array>) : null;
    return new Response(body, { status: range ? 206 : 200, headers });
  });
}

export async function GET(request: NextRequest): Promise<Response> {
  return answer(request, true);
}

export async function HEAD(request: NextRequest): Promise<Response> {
  return answer(request, false);
}
