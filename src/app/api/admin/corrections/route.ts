// POST /api/admin/corrections — a moderator's decision on a correction request from /corrections:
// accepted (DeshMap should change something), rejected, or done (changed). The author sees the
// status on /corrections; the note is for moderators. Logged in app.moderation_log.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { REVIEW_STATUSES, reviewCorrection } from '@/app/corrections/review';
import { requireAdmin } from '@/lib/auth/guard';
import { refuse } from '@/lib/contrib/http';
import { cleanReason } from '@/lib/contrib/rules';
import { sql } from '@/lib/db';
import { json, readJson } from '@/lib/http';

export const dynamic = 'force-dynamic';

const body = z.object({
  requestId: z.string().regex(/^[1-9][0-9]{0,17}$/),
  status: z.enum(REVIEW_STATUSES),
  note: z.string().max(2_000).optional(),
});

export async function POST(request: NextRequest): Promise<Response> {
  const { admin, response } = await requireAdmin(request);
  if (response) return response;
  const parsed = await readJson(request, body, 4_096);
  if (!parsed.ok) return parsed.response;
  const note = parsed.data.note ? cleanReason(parsed.data.note) : '';
  const outcome = await reviewCorrection(sql, { requestId: parsed.data.requestId, status: parsed.data.status, note: note || null, actor: admin.label });
  if (outcome === 'not_found') return refuse(404, 'not_found');
  if (outcome === 'conflict') return refuse(409, 'wrong_status');
  return json({ ok: true });
}
