// POST /api/admin/login — the moderation console's sign-in with DESHMAP_ADMIN_KEY. A handful of
// tries per IP per quarter hour; the key is compared in constant time; every attempt is logged.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { adminKeyMatches, startAdminSession } from '@/lib/auth/admin';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { cleanLine, clipLetters } from '@/lib/contrib/rules';
import { logAction } from '@/lib/contrib/store';
import { json, readJson } from '@/lib/http';

export const dynamic = 'force-dynamic';

const Body = z.object({ key: z.string().max(512), label: z.string().max(400).optional() });

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.adminSignInIp);
  if (refused) return refused;
  const body = await readJson(request, Body, 2_048);
  if (!body.ok) return body.response;
  const label = clipLetters(cleanLine(body.data.label ?? ''), 40) || 'moderator';

  if (!adminKeyMatches(body.data.key)) {
    await logAction({ actor: label, action: 'sign_in_failed' });
    return refuse(403, 'wrong_key');
  }
  await startAdminSession(label);
  await logAction({ actor: label, action: 'sign_in' });
  return json({ ok: true });
}
