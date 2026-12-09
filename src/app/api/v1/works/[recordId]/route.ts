// GET /api/v1/works/{recordId} — one work, with every published field of every record in it. Any
// member record id (T-, C-, P-, L-, G-) answers with the same work; `id` is the work's own address.

import type { NextRequest } from 'next/server';
import { getWork } from '@/lib/data';
import { notFound } from '@/lib/http';
import { api, preflight, ok } from '../../_lib/http';
import { workDetailJson } from '../../_lib/shapes';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ recordId: string }> }): Promise<Response> {
  return api(request, async ({ origin }) => {
    const { recordId } = await params;
    const work = await getWork(recordId);
    if (!work) return notFound('No work has this record id. Record ids look like T-1082903, C-172680, P-346833.');
    return ok(workDetailJson(work, origin));
  });
}
