// POST /api/auth/logout — signs this browser out (and forgets its device identity, see endSession).

import type { NextRequest } from 'next/server';
import { endSession } from '@/lib/auth/session';
import { guardWrite } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  await endSession();
  return json({ ok: true });
}
