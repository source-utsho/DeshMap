// GET /api/capture/work?id=<record id> — one work as the capture flow needs it after the person
// chose it from search: its headline and its sites with their keys (src/lib/data/capture.ts). The
// same as opening the work's page; no position is sent.

import type { NextRequest } from 'next/server';
import { captureWork } from '@/lib/data/capture';
import { clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { parseRecordId } from '@/lib/ids/record';

export const dynamic = 'force-dynamic';

const LIMIT = { bucket: 'capture-work:ip', limit: 300, windowSec: 600 };

export async function GET(request: NextRequest): Promise<Response> {
  const record = parseRecordId(request.nextUrl.searchParams.get('id') ?? '');
  if (!record) return notFound('No such work.');
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  const work = await captureWork(record.id);
  if (!work) return notFound('No such work.');
  return json(work, { cache: 'private, no-store' });
}
