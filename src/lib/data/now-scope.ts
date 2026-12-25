// Which works a feed covers: those of a place, and those of what a person follows. Each is a condition
// on `pub.work w`, read by the record's events (./now.ts), by the posts among them (./now-posts.ts) and
// by the posts of a page (src/lib/posts/read.ts).

import 'server-only';
import type { Fragment } from 'postgres';
import { sql, type Sql } from '../db';
import { isPlaceId, parseNumericId } from '../ids';
import { parseRecordId } from '../ids/record';

/** Which works a place's feed reads: those with a place row in it (a work in two unions counts once). */
export function placeWhere(placeId: string, tier: string): Fragment {
  switch (tier) {
    case 'union':
    case 'pourashava':
      return sql`w.work_id in (select wp.work_id from pub.work_place wp where wp.union_id = ${placeId})`;
    case 'upazila':
    case 'city_corporation':
      return sql`w.work_id in (select wp.work_id from pub.work_place wp where wp.upazila_id = ${placeId})`;
    case 'district':
      return sql`w.work_id in (select wp.work_id from pub.work_place wp where wp.district_id = ${placeId})`;
    case 'division':
      return sql`w.work_id in (select wp.work_id from pub.work_place wp where wp.district_id in
        (select d.place_id from pub.place d where d.tier = 'district' and d.parent_id = ${placeId}))`;
    default:
      // The country: every work, placed or not.
      return sql`true`;
  }
}

/** One entry of the device's follow list. `office` is read once that kind exists (card C2). */
export interface FollowTarget {
  kind: string;
  id: string;
}

/** What a follow list covers. */
export interface FollowScope {
  /** Its works, found from the pages: for the events, which need all of them. */
  where: Fragment;
  /**
   * The same works, asked of one: for a post, which has its work already. By `where` Postgres gathered
   * the works of a long list of pages again for every post, and took minutes.
   */
  covers: Fragment;
  /** The whole country is followed. */
  country: boolean;
  /** The followed pages themselves, whose posts are read too (step 3). A followed work is in `where`. */
  places: string[];
  offices: string[];
  firms: string[];
}

/**
 * The works the follow list covers, as one condition, or null when it covers nothing. The list is
 * only read here: it is never written anywhere (A13, docs/SPEC.md §9). The condition comes back
 * boxed: a query fragment is a thenable, so returning it bare from an async function would run it.
 */
export async function followingWhere(follows: FollowTarget[], db: Sql = sql): Promise<FollowScope | null> {
  const records: string[] = [];
  const offices: string[] = [];
  const firms: string[] = [];
  const placeIds: string[] = [];
  for (const f of follows) {
    if (f.kind === 'work') {
      const id = parseRecordId(f.id)?.id;
      if (id) records.push(id);
    } else if (f.kind === 'office' || f.kind === 'firm') {
      const id = parseNumericId(f.id);
      if (id) (f.kind === 'office' ? offices : firms).push(id);
    } else if (f.kind === 'place' && isPlaceId(f.id)) {
      placeIds.push(f.id);
    }
  }
  const tiers = placeIds.length ? await db<{ place_id: string; tier: string }[]>`select place_id, tier from pub.place where place_id = any(${placeIds})` : [];
  const pages = { places: placeIds, offices, firms };
  if (tiers.some((t) => t.tier === 'national')) return { where: sql`true`, covers: sql`true`, country: true, ...pages };
  const ofTier = (...names: string[]) => tiers.filter((t) => names.includes(t.tier)).map((t) => t.place_id);
  const unions = ofTier('union', 'pourashava');
  const upazilas = ofTier('upazila', 'city_corporation');
  const districts = ofTier('district');
  const divisions = ofTier('division');

  const parts: Fragment[] = [];
  if (records.length) parts.push(sql`select r.work_id from pub.record r where r.record_id = any(${records})`);
  if (offices.length) parts.push(sql`select x.work_id from pub.work x where x.office_id = any(${offices}::bigint[])`);
  if (firms.length) parts.push(sql`select x.work_id from pub.work x where x.firm_id = any(${firms}::bigint[])`);
  if (unions.length) parts.push(sql`select wp.work_id from pub.work_place wp where wp.union_id = any(${unions})`);
  if (upazilas.length) parts.push(sql`select wp.work_id from pub.work_place wp where wp.upazila_id = any(${upazilas})`);
  if (districts.length) parts.push(sql`select wp.work_id from pub.work_place wp where wp.district_id = any(${districts})`);
  if (divisions.length)
    parts.push(sql`select wp.work_id from pub.work_place wp where wp.district_id in (select d.place_id from pub.place d where d.tier = 'district' and d.parent_id = any(${divisions}))`);
  if (parts.length === 0) return null;
  const union = parts.reduce((all, part) => sql`${all} union all ${part}`);
  const covers = sql`(w.office_id = any(${offices}::bigint[]) or w.firm_id = any(${firms}::bigint[])
    or w.work_id = any(array(select r.work_id from pub.record r where r.record_id = any(${records})))
    or exists (select 1 from pub.work_place wp where wp.work_id = w.work_id and (
         wp.union_id = any(${unions}) or wp.upazila_id = any(${upazilas}) or wp.district_id = any(${districts})
         or wp.district_id in (select d.place_id from pub.place d where d.tier = 'district' and d.parent_id = any(${divisions})))))`;
  return { where: sql`w.work_id in (${union})`, covers, country: false, ...pages };
}
