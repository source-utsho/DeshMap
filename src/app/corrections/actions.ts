'use server';

// The /corrections form's server action. Works without JavaScript (a plain form post answered
// with a 303 to the page), and with it (Next.js runs it in place). Next.js checks that a server
// action comes from this site (Origin against Host); on top of that: an IP rate limit, then the
// device identity, then a per-identity limit (docs/ARCHITECTURE.md "Server helpers").

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { clientIp, ipKey } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { identityOrRefusal } from '@/lib/identity';
import { parseRequest, storeRequest } from './request';

function back(params: Record<string, string | null | undefined>, hash = 'form'): never {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  redirect(`/corrections?${q.toString()}#${hash}`);
}

export async function sendCorrection(form: FormData): Promise<void> {
  const fields = Object.fromEntries([...form.entries()].filter(([k]) => !k.startsWith('$ACTION')).map(([k, v]) => [k, typeof v === 'string' ? v : '']));
  const keep = { record: fields.record || null, indicator: fields.indicator || null };
  const parsed = parseRequest(fields);
  if (!parsed.ok) back({ ...keep, error: parsed.error });

  const ip = ipKey(clientIp(await headers()));
  const byIp = await rateLimit({ bucket: 'corrections:ip', key: ip, limit: 10, windowSec: 3600 });
  if (!byIp.allowed) back({ ...keep, error: 'rate' });
  const identity = await identityOrRefusal();
  if (identity instanceof Response) back({ ...keep, error: 'rate' });
  if (identity.blocked) back({ ...keep, error: 'blocked' });
  const byIdentity = await rateLimit({ bucket: 'corrections:identity', key: identity.identityId, limit: 20, windowSec: 86_400 });
  if (!byIdentity.allowed) back({ ...keep, error: 'rate' });

  await storeRequest(sql, identity.identityId, parsed.request);
  back({ record: parsed.request.recordId, sent: '1' }, 'sent');
}
