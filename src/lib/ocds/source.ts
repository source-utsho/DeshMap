// Reads works from `pub` for OCDS, many at a time: the API's release pages and the nightly bulk
// file (scripts/export-ocds.ts) both come through here, so they cannot differ. Set-based queries on
// primary keys and `record (work_id)`; a batch of 1,000 works costs a handful of queries.
//
// This is the one reader of `pub` outside src/lib/data (docs/ARCHITECTURE.md "Open data"): the
// data layer reads one work at a time for pages; the export needs every work, in batches. It does
// not import 'server-only' because the export script runs it under plain Node.

import { sql as defaultSql, type Sql } from '../db';
import { isPlaceTier, isPrecision, isRecordKind, type AnyPlaceTier, type RecordKind } from '../i18n/glossary';
import { publishedDetail } from '../data/record-detail';
import type { GeoJsonGeometry } from '../data/types';
import { parseRecordId } from '../ids/record';
import { parseOcid } from './rules';
import type { OcdsFirm, OcdsOffice, OcdsPlace, OcdsRecord, OcdsWork, OcdsWorkPlace } from './types';
import { PUBLISHABLE_SQL } from '@/lib/loc/licence';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * Works that have at least one e-GP record, or (round 2, R1) are made of awards published outside
 * e-GP (World Bank, AIIB, IsDB, BPPA: their address is such a record) - the ones OCDS covers -
 * after `afterWorkId`, in work id order.
 */
export async function listOcdsWorkIds(afterWorkId: string | null, limit: number, db: Sql = defaultSql): Promise<string[]> {
  const rows = await db<{ work_id: string }[]>`
    select w.work_id::text as work_id from pub.work w
     where w.work_id > ${afterWorkId ?? '0'}::bigint
       and ((coalesce(w.n_plans, 0) + coalesce(w.n_tenders, 0) + coalesce(w.n_contracts, 0)) > 0
            or w.anchor_record_id ~ '^(WN|WC|B|BN|MC|MN)-')
     order by w.work_id
     limit ${limit}`;
  return rows.map((r) => r.work_id);
}

/** How many works OCDS covers (for the bulk file's manifest and the API index). */
export async function countOcdsWorks(db: Sql = defaultSql): Promise<number> {
  const [row] = await db<{ n: number }[]>`
    select count(*)::int as n from pub.work
     where (coalesce(n_plans, 0) + coalesce(n_tenders, 0) + coalesce(n_contracts, 0)) > 0
        or anchor_record_id ~ '^(WN|WC|B|BN|MC|MN)-'`;
  return row.n;
}

/** The work an ocid ("ocds-deshmap-P-346833", "ocds-deshmap-W…") or any member record id names. */
export async function workIdForOcdsId(text: string, db: Sql = defaultSql): Promise<string | null> {
  const parsed = parseOcid(text);
  if (parsed && 'workId' in parsed) {
    const [row] = await db<{ work_id: string }[]>`select work_id::text as work_id from pub.work where work_id = ${parsed.workId}::bigint`;
    return row?.work_id ?? null;
  }
  // Only a well-formed record id reaches the database: a NUL or any other control character made
  // Postgres raise an error and the API answer 500 (review round 1, 9 Dec 2026).
  const recordId = parseRecordId(parsed ? parsed.recordId : text)?.id;
  if (!recordId || recordId.length > 60) return null;
  const [row] = await db<{ work_id: string }[]>`select work_id::text as work_id from pub.record where record_id = ${recordId}`;
  return row?.work_id ?? null;
}

/** When `pub` was built: the packages' publishedDate, and how the export notices a rebuild under it. */
export async function pubBuiltAt(db: Sql = defaultSql): Promise<string | null> {
  const [row] = await db<{ at: Date | null }[]>`select built_at as at from pub.build_info limit 1`;
  return iso(row?.at ?? null);
}

interface WorkRow {
  work_id: string;
  title_en: string | null;
  title_bn: string | null;
  work_type: string | null;
  stage: string | null;
  overdue: boolean | null;
  status_published: boolean | null;
  plan_stale: boolean | null;
  estimate_taka: string | null;
  planned_completion: string | null;
  office_id: string | null;
}

interface RecordRow {
  work_id: string;
  record_id: string;
  kind: string;
  tender_id: string | null;
  source_url: string | null;
  title_en: string | null;
  title_bn: string | null;
  description: string | null;
  office_id: string | null;
  procurement_nature: string | null;
  procurement_method: string | null;
  funding_source: string | null;
  project_code: string | null;
  project_name: string | null;
  value_taka: string | null;
  published_at: Date | null;
  closes_at: Date | null;
  signed_at: string | null;
  planned_start: string | null;
  planned_completion: string | null;
  actual_end: string | null;
  status: string | null;
  firm_id: string | null;
  n_bids: number | null;
  official_name: string | null;
  official_designation: string | null;
  official_phone: string | null;
  official_email: string | null;
  office_address: string | null;
  detail: Record<string, unknown> | null;
  synced_at: Date | null;
}

interface PlaceRowDb {
  work_id: string;
  seq: number;
  precision: number;
  place_id: string | null;
  geometry: string | null;
  road_code: string | null;
}

/**
 * The works with these ids, with everything OCDS needs, in the order asked (ids not found are left
 * out). Geometry is read only for P1 and P2 rows: nothing coarser is ever a point.
 */
export async function readOcdsWorks(workIds: readonly string[], db: Sql = defaultSql): Promise<OcdsWork[]> {
  if (workIds.length === 0) return [];
  const ids = [...workIds];
  const [works, records, places] = await Promise.all([
    db<WorkRow[]>`
      select work_id::text as work_id, title_en, title_bn, work_type, stage, overdue, status_published, plan_stale,
             estimate_taka::text as estimate_taka, planned_completion::text as planned_completion, office_id::text as office_id
        from pub.work where work_id = any(${ids}::bigint[])`,
    db<RecordRow[]>`
      select work_id::text as work_id, record_id, kind, tender_id::text as tender_id, source_url, title_en, title_bn, description,
             office_id::text as office_id, procurement_nature, procurement_method, funding_source, project_code, project_name,
             value_taka::text as value_taka, published_at, closes_at, signed_at::text as signed_at,
             planned_start::text as planned_start, planned_completion::text as planned_completion, actual_end::text as actual_end,
             status, firm_id::text as firm_id, n_bids, official_name, official_designation, official_phone, official_email,
             office_address, detail, synced_at
        from pub.record where work_id = any(${ids}::bigint[])
       order by work_id, record_id`,
    db<PlaceRowDb[]>`
      select wp.work_id::text as work_id, wp.seq, wp.precision, wp.place_id,
             -- (not coordinates from an ODbL or unlicensed source: src/lib/loc/licence.ts)
             case when wp.precision <= 2 and wp.geom is not null and ${db.unsafe(PUBLISHABLE_SQL)} then st_asgeojson(wp.geom, 6) end as geometry,
             wp.road_code
        from pub.work_place wp where wp.work_id = any(${ids}::bigint[])
       order by wp.work_id, wp.seq`,
  ]);

  const officeIds = [...new Set([...works.map((w) => w.office_id), ...records.map((r) => r.office_id)].filter((v): v is string => !!v))];
  const firmIds = [...new Set(records.map((r) => r.firm_id).filter((v): v is string => !!v))];
  const placeIds = [...new Set(places.map((p) => p.place_id).filter((v): v is string => !!v))];
  const [offices, firms, placeRows] = await Promise.all([
    officeIds.length
      ? db<{ office_id: string; name: string; address: string | null; district_en: string | null }[]>`
          select o.office_id::text as office_id, o.name, o.address, d.name_en as district_en
            from pub.office o left join pub.place d on d.place_id = o.district_id
           where o.office_id = any(${officeIds}::bigint[])`
      : Promise.resolve([]),
    firmIds.length
      ? db<{ firm_id: string; name: string; address: string | null }[]>`
          select firm_id::text as firm_id, name, address from pub.firm where firm_id = any(${firmIds}::bigint[])`
      : Promise.resolve([]),
    placeIds.length
      ? db<{ place_id: string; tier: string; name_en: string; name_bn: string; district_en: string | null }[]>`
          select p.place_id, p.tier, p.name_en, p.name_bn, d.name_en as district_en
            from pub.place p left join pub.place d on d.place_id = p.district_id and p.tier not in ('district', 'division', 'national')
           where p.place_id = any(${placeIds}::text[])`
      : Promise.resolve([]),
  ]);

  const officeById = new Map<string, OcdsOffice>(offices.map((o) => [o.office_id, { officeId: o.office_id, name: o.name, address: o.address, districtNameEn: o.district_en }]));
  const firmById = new Map<string, OcdsFirm>(firms.map((f) => [f.firm_id, { firmId: f.firm_id, name: f.name, address: f.address }]));
  const placeById = new Map<string, OcdsPlace>(
    placeRows.map((p) => [p.place_id, { placeId: p.place_id, tier: (isPlaceTier(p.tier) ? p.tier : 'union') as AnyPlaceTier, nameEn: p.name_en, nameBn: p.name_bn, districtNameEn: p.district_en }]),
  );

  const recordsByWork = new Map<string, OcdsRecord[]>();
  for (const r of records) {
    if (!isRecordKind(r.kind)) continue;
    const list = recordsByWork.get(r.work_id) ?? [];
    list.push({
      recordId: r.record_id,
      kind: r.kind as RecordKind,
      tenderId: r.tender_id,
      sourceUrl: r.source_url,
      titleEn: r.title_en,
      titleBn: r.title_bn,
      description: r.description,
      officeId: r.office_id,
      procurementNature: r.procurement_nature,
      procurementMethod: r.procurement_method,
      fundingSource: r.funding_source,
      projectCode: r.project_code,
      projectName: r.project_name,
      valueTaka: r.value_taka,
      publishedAt: iso(r.published_at),
      closesAt: iso(r.closes_at),
      signedAt: r.signed_at,
      plannedStart: r.planned_start,
      plannedCompletion: r.planned_completion,
      actualEnd: r.actual_end,
      status: r.status,
      firmId: r.firm_id,
      nBids: r.n_bids,
      officialName: r.official_name,
      officialDesignation: r.official_designation,
      officialPhone: r.official_phone,
      officialEmail: r.official_email,
      officeAddress: r.office_address,
      detail: publishedDetail(r.detail),
      syncedAt: iso(r.synced_at),
    });
    recordsByWork.set(r.work_id, list);
  }

  const placesByWork = new Map<string, OcdsWorkPlace[]>();
  for (const p of places) {
    const list = placesByWork.get(p.work_id) ?? [];
    list.push({
      seq: p.seq,
      precision: isPrecision(p.precision) ? p.precision : 6,
      place: p.place_id ? (placeById.get(p.place_id) ?? null) : null,
      geometry: p.geometry ? (JSON.parse(p.geometry) as GeoJsonGeometry) : null,
      roadCode: p.road_code,
    });
    placesByWork.set(p.work_id, list);
  }

  const byId = new Map(works.map((w) => [w.work_id, w]));
  const out: OcdsWork[] = [];
  for (const id of ids) {
    const w = byId.get(id);
    if (!w) continue;
    const recs = recordsByWork.get(id) ?? [];
    const offs: Record<string, OcdsOffice> = {};
    for (const oid of [w.office_id, ...recs.map((r) => r.officeId)]) {
      const o = oid ? officeById.get(oid) : undefined;
      if (o) offs[o.officeId] = o;
    }
    const fs: Record<string, OcdsFirm> = {};
    for (const r of recs) {
      const f = r.firmId ? firmById.get(r.firmId) : undefined;
      if (f) fs[f.firmId] = f;
    }
    out.push({
      workId: id,
      titleEn: w.title_en,
      titleBn: w.title_bn,
      workType: w.work_type,
      stage: w.stage ?? 'planned',
      overdue: Boolean(w.overdue),
      statusPublished: Boolean(w.status_published),
      planStale: Boolean(w.plan_stale),
      estimateTaka: w.estimate_taka,
      plannedCompletion: w.planned_completion,
      officeId: w.office_id,
      records: recs,
      places: placesByWork.get(id) ?? [],
      offices: offs,
      firms: fs,
    });
  }
  return out;
}
