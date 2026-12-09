// POST /api/admin/photo — takes one photo of a set off the site; the rest of the set stays.

import type { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/guard';
import { refuse } from '@/lib/contrib/http';
import { cleanLine, clipLetters, MAX_REASON_LETTERS, photoModerationBody } from '@/lib/contrib/rules';
import { ContribError, removePhoto } from '@/lib/contrib/store';
import { json, readJson } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  const { admin, response } = await requireAdmin(request);
  if (response) return response;
  const body = await readJson(request, photoModerationBody, 4_096);
  if (!body.ok) return body.response;
  const reason = clipLetters(cleanLine(body.data.reason), MAX_REASON_LETTERS);
  if (!reason) return refuse(400, 'reason_needed');
  try {
    await removePhoto({ mediaId: body.data.mediaId, reason, actor: admin.label });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof ContribError) return refuse(error.code === 'not_found' ? 404 : 409, error.code);
    throw error;
  }
}
