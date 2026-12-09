// GET /api/v1/offices/{id} — a buying office: what it buys, by year, the firms it uses most and the
// districts its works are in. Its works: /api/v1/works?office={id}.

import type { NextRequest } from 'next/server';
import { getOffice, getOfficeStats } from '@/lib/data';
import { notFound } from '@/lib/http';
import { api, ok, preflight } from '../../_lib/http';
import { officeJson } from '../../_lib/shapes';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ officeId: string }> }): Promise<Response> {
  return api(request, async ({ origin }) => {
    const { officeId } = await params;
    const office = await getOffice(officeId);
    if (!office) return notFound('No such office.');
    return ok(officeJson(office, await getOfficeStats(office.officeId), origin));
  });
}
