// GET /api/v1/firms/{id} — a firm: its contracts added up, by year, the offices it works for most,
// the districts its works are in, and the debarment list entries that carry its name (matched by
// name, and district where both say one: "a firm of this name is listed", not proof it is this firm).
// Its works: /api/v1/works?firm={id}.

import type { NextRequest } from 'next/server';
import { getFirm, getFirmStats } from '@/lib/data';
import { notFound } from '@/lib/http';
import { api, ok, preflight } from '../../_lib/http';
import { firmJson } from '../../_lib/shapes';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ firmId: string }> }): Promise<Response> {
  return api(request, async ({ origin }) => {
    const { firmId } = await params;
    const firm = await getFirm(firmId);
    if (!firm) return notFound('No such firm.');
    return ok(firmJson(firm, await getFirmStats(firm.firmId), origin));
  });
}
