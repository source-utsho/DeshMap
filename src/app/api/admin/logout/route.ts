// POST /api/admin/logout — ends the moderator session of this browser.

import type { NextRequest } from 'next/server';
import { endAdminSession } from '@/lib/auth/admin';
import { guardWrite } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { logAction } from '@/lib/contrib/store';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.adminIp);
  if (refused) return refused;
  const admin = await endAdminSession();
  if (admin) await logAction({ actor: admin.label, action: 'sign_out' });
  return json({ ok: true });
}
