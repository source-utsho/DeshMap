// GET /api/v1/ocds/releases/{ocid or record id} — one work as an OCDS 1.1 release package. Any
// member record id finds the work ("T-1082903"), as does its ocid ("ocds-deshmap-P-346833").

import type { NextRequest } from 'next/server';
import { notFound } from '@/lib/http';
import { buildPackage } from '@/lib/ocds/release';
import { workIdForOcdsId } from '@/lib/ocds/source';
import { api, ok, preflight } from '../../../_lib/http';
import { dataBuiltAt, releasesOf } from '../../../_lib/ocds';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return api(request, async ({ origin }) => {
    const { id } = await params;
    let text = id.trim();
    try {
      text = decodeURIComponent(text);
    } catch {
      // Already decoded, or not encoded at all: use it as it is.
    }
    const workId = text.length <= 80 ? await workIdForOcdsId(text) : null;
    if (!workId) return notFound('No work has this ocid or record id.');
    const [release] = await releasesOf([workId]);
    if (!release) return notFound('This work is a local council work or an ADP project: those are budget lines, not contracting processes, and are not published as OCDS. See /api/v1/works/{recordId}.');
    const uri = `${origin}/api/v1/ocds/releases/${encodeURIComponent(release.ocid)}`;
    return ok(buildPackage([release], { origin, uri, publishedDate: await dataBuiltAt() }));
  });
}
