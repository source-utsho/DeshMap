// POST /api/admin/moderate — approve or reject a waiting item, or take down an approved one.

import type { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/guard';
import { refuse } from '@/lib/contrib/http';
import { placeAtPoint } from '@/lib/contrib/places';
import { cleanLine, clipLetters, MAX_REASON_LETTERS, moderationBody } from '@/lib/contrib/rules';
import { ContribError, moderate } from '@/lib/contrib/store';
import { json, readJson } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  const { admin, response } = await requireAdmin(request);
  if (response) return response;
  const body = await readJson(request, moderationBody, 4_096);
  if (!body.ok) return body.response;
  const { contributionId, action } = body.data;
  const reason = body.data.reason ? clipLetters(cleanLine(body.data.reason), MAX_REASON_LETTERS) : null;
  try {
    await moderate({ contributionId, action, reason, actor: admin.label }, placeAtPoint);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof ContribError) return refuse(error.code === 'not_found' ? 404 : 409, error.code);
    throw error;
  }
}
