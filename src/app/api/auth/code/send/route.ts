// POST /api/auth/code/send — sends a six-digit code to an email address or a Bangladesh mobile
// number (network step 2, B3, B4, B9–B11, B28; PLAN §2 e, f). Behind DESHMAP_NET_SIGNUP: off, the
// address does not exist.
//
// No enumeration (B10): nothing here looks an account up. Known, unknown and refused addresses run
// the same steps (requestCode never reads app.account, account_way or refused_mark) and get the
// same answer; who the address belongs to is told only after the right code (code/check).

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requestCode } from '@/lib/auth/code';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { isOwnPageRequest, json, notFound, problem, readJson } from '@/lib/http';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const Body = z.object({ way: z.enum(['email', 'mobile']), to: z.string().max(320) }).strict();

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.codeIp);
  if (refused) return refused;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const body = await readJson(request, Body, 1_024);
  if (!body.ok) return body.response;

  const result = await requestCode(body.data.way, body.data.to);
  if (result.ok) return json(result.shown === undefined ? { ok: true } : { ok: true, shown: result.shown });
  switch (result.why) {
    case 'not_set_up':
      return refuse(400, 'not_set_up');
    case 'invalid':
      return refuse(422, 'invalid');
    case 'wait':
    case 'limited': {
      const wait = Math.max(1, Math.ceil(result.retryAfterSec));
      return problem(429, result.why, result.why, undefined, { retryAfter: wait }, { 'retry-after': String(wait) });
    }
    case 'stopped':
      return problem(503, 'stopped', 'stopped', undefined, { open: result.open });
    case 'failed':
      return refuse(502, 'failed');
  }
}
