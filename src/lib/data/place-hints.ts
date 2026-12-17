// The place a work's title names, for its page (card PH; src/lib/loc/hint.ts): rows of
// pub.place_hint (etl/build/51_place_hint.sql), which holds only what the page shows. One small
// keyed read per work page.
//
// The table exists from the first nightly build after step 51 was added; before that, and in a
// database without it, a work has no hint. DESHMAP_HINT_TABLE=pub_next.place_hint lets a dev server
// read a built but not yet swapped table (the e2e test before the next swap); nothing else is allowed.

import 'server-only';
import { sql, type Sql } from '@/lib/db';
import type { HintRow } from '@/lib/loc/hint';

const TABLES = ['pub.place_hint', 'pub_next.place_hint'] as const;

export function hintTable(name: string | undefined = process.env.DESHMAP_HINT_TABLE): string {
  return (TABLES as readonly string[]).includes(name ?? '') ? name! : 'pub.place_hint';
}

export async function getPlaceHintRows(workId: string, db: Sql = sql, table: string = hintTable()): Promise<HintRow[]> {
  const t = hintTable(table);
  try {
    const rows = await db<
      {
        part: number;
        n_parts: number;
        phrase: string;
        n_places: number;
        rank: number;
        feature_id: string;
        source: string;
        kind: string;
        name: string;
        name_bn: string | null;
        union_name: string | null;
        upazila_name: string | null;
        lon: number | null;
        lat: number | null;
        other_work: string | null;
      }[]
    >`select part, n_parts, phrase, n_places, rank, feature_id, source, kind, name, name_bn, union_name, upazila_name,
             st_x(geom) as lon, st_y(geom) as lat, other_work
        from ${db(t)} where work_id = ${workId} order by part, rank`;
    return rows.map((r) => ({
      part: r.part,
      nParts: r.n_parts,
      phrase: r.phrase,
      nPlaces: r.n_places,
      rank: r.rank,
      featureId: r.feature_id,
      source: r.source,
      kind: r.kind,
      name: r.name,
      nameBn: r.name_bn,
      unionName: r.union_name,
      upazilaName: r.upazila_name,
      point: r.lon !== null && r.lat !== null ? [Number(r.lon), Number(r.lat)] : null,
      otherWork: r.other_work,
    }));
  } catch (error) {
    // undefined_table / invalid_schema_name: no hints yet (see the head of this file)
    const code = (error as { code?: string }).code;
    if (code === '42P01' || code === '3F000') return [];
    throw error;
  }
}
