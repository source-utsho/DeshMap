// The few reads of `pub` this feature needs that the data layer does not offer: where a point
// falls on DeshMap's outlines, how far a pin is from the place the records name, member records of
// a work and light headlines for lists. Read-only, parameterised, each an index lookup.
// (Candidates to move into src/lib/data; kept here so the contributions feature owns its queries.)

import 'server-only';
import { sql, type Sql } from '../db';
import type { PlaceRef } from '../data/types';
import type { AnyPlaceTier, WorkType } from '../i18n';
import type { PlaceOfPoint } from './store';

/**
 * The union (or pourashava), upazila (or city corporation) and district a point lies in. `db` lets
 * a member's position be looked up inside a transaction of its own (src/lib/auth/position.ts).
 */
export async function placeAtPoint(lng: number, lat: number, db: Sql = sql): Promise<PlaceOfPoint> {
  const rows = await db<{ place_id: string; tier: string; parent_id: string | null; district_id: string | null }[]>`
    select place_id, tier, parent_id, district_id from pub.place
     where status = 'current' and geom is not null
       and tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district')
       and st_intersects(geom, st_setsrid(st_makepoint(${lng}, ${lat}), 4326))`;
  const lowest = rows.find((r) => r.tier === 'union') ?? rows.find((r) => r.tier === 'pourashava');
  const middle = rows.find((r) => r.tier === 'upazila') ?? rows.find((r) => r.tier === 'city_corporation');
  const district = rows.find((r) => r.tier === 'district');
  return {
    unionId: lowest?.place_id ?? null,
    upazilaId: middle?.place_id ?? lowest?.parent_id ?? null,
    districtId: district?.place_id ?? middle?.district_id ?? lowest?.district_id ?? null,
  };
}

/**
 * For a point that no outline holds: the nearest upazila (or city corporation), else the nearest
 * district, within `metres`. Never a union: at the edge of an outline nobody can say which one.
 */
export async function nearestPlace(lng: number, lat: number, metres: number, db: Sql = sql): Promise<PlaceOfPoint> {
  // In Bangladesh a degree is 99 km or more, both ways: the box is never smaller than the circle.
  const [near] = await db<{ place_id: string; tier: string; district_id: string | null }[]>`
    with pt as (select st_setsrid(st_makepoint(${lng}, ${lat}), 4326) as g)
    select p.place_id, p.tier, p.district_id from pub.place p, pt
     where p.status = 'current' and p.tier in ('upazila', 'city_corporation', 'district')
       and p.geom && st_expand(pt.g, ${metres / 99_000}::float8)
       and st_dwithin(p.geom::geography, pt.g::geography, ${metres}::float8)
     order by p.tier = 'district', st_distance(p.geom::geography, pt.g::geography)
     limit 1`;
  if (!near) return { unionId: null, upazilaId: null, districtId: null };
  if (near.tier === 'district') return { unionId: null, upazilaId: null, districtId: near.place_id };
  return { unionId: null, upazilaId: near.place_id, districtId: near.district_id };
}

export interface PointCheck {
  /** The point lies inside the place's outline. */
  inside: boolean;
  /** Metres from the outline (0 inside). */
  metres: number;
}

/** For moderators: is a pin (or a photo's GPS) in the place the records name, and if not, how far out. */
export async function pointVersusPlace(lng: number, lat: number, placeId: string): Promise<PointCheck | null> {
  const [row] = await sql<{ inside: boolean; metres: number }[]>`
    with pt as (select st_setsrid(st_makepoint(${lng}, ${lat}), 4326) as g)
    select st_intersects(p.geom, pt.g) as inside, round(st_distance(p.geom::geography, pt.g::geography))::int as metres
      from pub.place p, pt where p.place_id = ${placeId} and p.geom is not null`;
  return row ? { inside: row.inside, metres: row.metres } : null;
}

/** Every record id of a work (app tables store record ids; a work's members can change between builds). */
export async function memberRecordIds(workId: string): Promise<string[]> {
  if (!/^[1-9]\d{0,15}$/.test(workId)) return [];
  const rows = await sql<{ record_id: string }[]>`select record_id from pub.record where work_id = ${workId}`;
  return rows.map((r) => r.record_id);
}

export interface WorkSummary {
  /** The record id asked about. */
  recordId: string;
  /** The work's own address (its anchor record). */
  anchorRecordId: string;
  headlineBn: string | null;
  headlineEn: string | null;
  title: string | null;
  workType: WorkType;
  place: PlaceRef | null;
  precision: number;
}

/** Headline and place of the works some record ids belong to, for /me and the moderation queue. */
export async function workSummaries(recordIds: string[]): Promise<Map<string, WorkSummary>> {
  const out = new Map<string, WorkSummary>();
  const ids = [...new Set(recordIds)];
  if (!ids.length) return out;
  const rows = await sql<{ record_id: string; anchor_record_id: string; headline_bn: string | null; headline_en: string | null; title_en: string | null; work_type: WorkType; best_precision: number | null; place_id: string | null; tier: AnyPlaceTier | null; name_bn: string | null; name_en: string | null; slug: string | null }[]>`
    select r.record_id, w.anchor_record_id, w.headline_bn, w.headline_en, coalesce(w.title_en, w.title_bn) as title_en, w.work_type, w.best_precision,
           p.place_id, p.tier, p.name_bn, p.name_en, p.slug
      from pub.record r join pub.work w on w.work_id = r.work_id
      left join pub.place p on p.place_id = coalesce(w.union_id, w.upazila_id, w.district_id)
     where r.record_id = any(${ids})`;
  for (const r of rows) {
    out.set(r.record_id, {
      recordId: r.record_id,
      anchorRecordId: r.anchor_record_id,
      headlineBn: r.headline_bn,
      headlineEn: r.headline_en,
      title: r.title_en,
      workType: r.work_type,
      place: r.place_id && r.tier ? { placeId: r.place_id, tier: r.tier, nameBn: r.name_bn ?? '', nameEn: r.name_en ?? '', slug: r.slug ?? '' } : null,
      precision: r.best_precision ?? 6,
    });
  }
  return out;
}
