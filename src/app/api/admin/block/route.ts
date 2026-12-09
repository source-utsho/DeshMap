// POST /api/admin/block — blocks (or unblocks) the device identity behind a contribution, and the
// accounts it contributed under. Its waiting items are rejected with the same reason.

import type { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/guard';
import { refuse } from '@/lib/contrib/http';
import { cleanReason } from '@/lib/contrib/rules';
import { blockBody } from '@/lib/contrib/bodies';
import { ContribError, setBlocked } from '@/lib/contrib/store';
import { json, readJson } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  const { admin, response } = await requireAdmin(request);
  if (response) return response;
  const body = await readJson(request, blockBody, 4_096);
  if (!body.ok) return body.response;
  const reason = body.data.reason ? cleanReason(body.data.reason) : '';
  if (body.data.action === 'block' && !reason) return refuse(400, 'reason_needed');
  try {
    const rejected = await setBlocked({ identityId: body.data.identityId, block: body.data.action === 'block', reason: reason || null, actor: admin.label });
    return json({ ok: true, rejected });
  } catch (error) {
    if (error instanceof ContribError) return refuse(404, error.code);
    throw error;
  }
}
