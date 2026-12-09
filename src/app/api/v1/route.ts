// GET /api/v1: what the API offers, where the guide is, the licence, and the bulk file.

import type { NextRequest } from 'next/server';
import { pubBuiltAt } from '@/lib/data';
import { latestBulkFile } from '@/lib/ocds/bulk';
import { DATA_LICENSE } from '@/lib/ocds/release';
import { OCID_PREFIX } from '@/lib/ocds/rules';
import { api, API_RATE, ok, preflight } from './_lib/http';
import { isoFromPg } from './_lib/query';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest): Promise<Response> {
  return api(request, async ({ origin }) => {
    const [builtAt, bulk] = await Promise.all([pubBuiltAt(), latestBulkFile()]);
    const base = `${origin}/api/v1`;
    return ok({
      name: 'DeshMap open data API',
      version: '1',
      documentation: `${origin}/data#api`,
      license: { url: DATA_LICENSE, attribution: 'DeshMap, from Bangladesh e-GP, local council and ADP pages; place outlines © BBS/OCHA (CC BY-IGO).', details: `${origin}/data#licences` },
      dataBuiltAt: isoFromPg(builtAt),
      rateLimit: { requests: API_RATE.limit, perSeconds: API_RATE.windowSec },
      endpoints: {
        works: `${base}/works{?place,firm,office,stage,type,fy,min,max,limit,cursor}`,
        work: `${base}/works/{recordId}`,
        places: `${base}/places{?tier,parent,limit,cursor}`,
        place: `${base}/places/{placeId}{?outline}`,
        placeWorks: `${base}/places/{placeId}/works{?stage,type,fy,min,max,limit,cursor}`,
        firm: `${base}/firms/{firmId}`,
        office: `${base}/offices/{officeId}`,
        search: `${base}/search{?q,limit}`,
        ocdsReleases: `${base}/ocds/releases{?limit,cursor}`,
        ocdsRelease: `${base}/ocds/releases/{ocidOrRecordId}`,
      },
      ocds: {
        version: '1.1',
        ocidPrefix: OCID_PREFIX,
        // Prefixes are issued by the Open Contracting Partnership; this one is provisional.
        ocidPrefixRegistered: false,
        bulk: bulk
          ? {
              url: `${origin}/data/download`,
              format: bulk.file.format,
              bytes: bulk.file.bytes,
              sha256: bulk.file.sha256,
              releases: bulk.file.releases,
              dataBuiltAt: bulk.file.dataBuiltAt,
              createdAt: bulk.file.createdAt,
            }
          : null,
      },
    });
  });
}
