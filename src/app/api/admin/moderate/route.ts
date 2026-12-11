// POST /api/admin/moderate — approve or reject a waiting item, or take down an approved one.

import type { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/guard';
import { refuse } from '@/lib/contrib/http';
import { placeAtPoint } from '@/lib/contrib/places';
import { cleanReason } from '@/lib/contrib/rules';
import { moderationBody } from '@/lib/contrib/bodies';
import { ContribError, moderate, type SitesOf } from '@/lib/contrib/store';
import { getWork } from '@/lib/data';
import { json, readJson } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** The work's pins with their site keys: an approved photo near one counts as a yes (docs/LOCATE.md method 8). */
const sitesOf: SitesOf = async (recordId) => {
  const work = await getWork(recordId);
  return (work?.places ?? []).flatMap((p) =>
    p.precision === 1 && p.placeKey && p.geometry?.type === 'Point' ? [{ placeKey: p.placeKey, at: p.geometry.coordinates as [number, number] }] : [],
  );
};

export async function POST(request: NextRequest): Promise<Response> {
  const { admin, response } = await requireAdmin(request);
  if (response) return response;
  const body = await readJson(request, moderationBody, 4_096);
  if (!body.ok) return body.response;
  const { contributionId, action } = body.data;
  const reason = body.data.reason ? cleanReason(body.data.reason) : null;
  try {
    await moderate({ contributionId, action, reason, actor: admin.label, sitesOf }, placeAtPoint);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof ContribError) return refuse(error.code === 'not_found' ? 404 : 409, error.code);
    throw error;
  }
}
