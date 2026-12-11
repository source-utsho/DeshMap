// The map's counts, kept in memory: per place, how many works (and how much taka) match the
// visitor's filters (docs/SPEC.md §1). Counting from `pub.work_place` in SQL costs 0.2 s per tier
// warm and seconds cold (30,000 primary-key reads into `pub.work`), too slow for a tile, so the
// rows of each feed stage are read once per data version into typed arrays and counted in
// JavaScript in about a millisecond, for any filter (src/lib/map/counting.ts has the rule).
//
// The rows are read from the same table, with the same stage column and the same "today" as the
// feed, so the map and the feed agree. The data version changes when the nightly build swaps
// `pub` (the table's oid) or the hourly update writes `work_place` (its row counters); it is
// checked at most every VERSION_CHECK_MS, so after an hourly run the two may differ for that long.
//
// Memory: about 30 bytes a row. The three "now" stages are 56,000 rows (2 MB, read in ~0.5 s);
// every stage together 1.34 M rows (40 MB), read only when someone filters by them.

import 'server-only';
import { createHash } from 'node:crypto';
import { sql } from '@/lib/db';
import type { FeedFilters } from '@/lib/data/filters';
import { feedClock, type FeedClock } from '@/lib/data/sections';
import { isPlaceTier, type AnyPlaceTier, type StageKey } from '@/lib/i18n/glossary';
import { buildScale, type Scale } from '../choropleth';
import type { BBox, LngLat } from '../config';
import {
  addCounts,
  countRows,
  dayNumber,
  emptyCounts,
  emptyStageRows,
  perPersonOf,
  rowFilter,
  takaOf,
  workTypeIndex,
  type Counts,
  type PlaceTree,
  type StageRows,
} from '../counting';
import type { Legend } from '../legend';
import { mapStages, METRICS, type Metric } from '../metric';
import { ZOOM_TIER_PLACES, ZOOM_TIERS, type ZoomTier } from '../tiers';

export type { Legend };

const VERSION_CHECK_MS = 10_000;
const COUNT_CACHE = 200;

export interface MapPlace {
  id: string;
  tier: AnyPlaceTier;
  parentId: string | null;
  districtId: string | null;
  nameBn: string;
  nameEn: string;
  population: number | null;
  bbox: BBox | null;
  centre: LngLat | null;
  hasOutline: boolean;
  current: boolean;
}

/** A place's works now (or in the chosen stages): what its chip and its sheet say. */
export interface PlaceNow {
  n: number;
  taka: number | null;
  perPerson: number | null;
  /** In the order the map counts them; stages with no works included. */
  byStage: { stage: StageKey; n: number }[];
}

/* ───────────────────────── the data version ───────────────────────── */

let versionCheck: { at: number; value: Promise<string> } | null = null;

/**
 * Changes when `pub` is rebuilt (the table is a new one) or the hourly update writes to it (its
 * insert/update/delete counters move). A short hash, for tile addresses.
 */
export function mapDataVersion(): Promise<string> {
  const now = Date.now();
  if (versionCheck && now - versionCheck.at < VERSION_CHECK_MS) return versionCheck.value;
  const value = (async () => {
    const [row] = await sql<{ v: string | null }[]>`
      select (select built_at::text from pub.build_info limit 1) || ':' || c.oid::text || ':' ||
             coalesce((s.n_tup_ins + s.n_tup_upd + s.n_tup_del)::text, '0') as v
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        left join pg_stat_user_tables s on s.relid = c.oid
       where n.nspname = 'pub' and c.relname = 'work_place'`;
    return createHash('sha256')
      .update(row?.v ?? 'none')
      .digest('base64url')
      .slice(0, 10);
  })();
  versionCheck = { at: now, value };
  value.catch(() => {
    if (versionCheck?.value === value) versionCheck = null;
  });
  return value;
}

/* ───────────────────────── one version's data ───────────────────────── */

interface PlaceRow {
  place_id: string;
  tier: string;
  parent_id: string | null;
  district_id: string | null;
  division_id: string | null;
  name_bn: string;
  name_en: string;
  population: number | null;
  has_outline: boolean;
  current: boolean;
  xmin: number | null;
  ymin: number | null;
  xmax: number | null;
  ymax: number | null;
  cx: number | null;
  cy: number | null;
}

interface WorkPlaceRow {
  w: number;
  d: string | null;
  u: string | null;
  n: string | null;
  s: number | null;
  t: string | null;
  f: string | null;
  v: number | null;
  x: boolean;
}

export class MapData {
  readonly places: MapPlace[];
  readonly indexOf: Map<string, number>;
  readonly tree: PlaceTree;
  private readonly stages = new Map<StageKey, Promise<StageRows>>();
  private readonly counted = new Map<string, Counts>();
  private readonly scales = new Map<string, Legend>();

  constructor(
    readonly version: string,
    rows: PlaceRow[],
  ) {
    this.places = rows.map((r) => ({
      id: r.place_id,
      tier: isPlaceTier(r.tier) ? r.tier : 'union',
      parentId: r.parent_id,
      districtId: r.district_id,
      nameBn: r.name_bn,
      nameEn: r.name_en,
      population: r.population,
      bbox: r.xmin === null ? null : [r.xmin, r.ymin!, r.xmax!, r.ymax!],
      centre: r.cx === null ? null : [r.cx, r.cy!],
      hasOutline: r.has_outline,
      current: r.current,
    }));
    this.indexOf = new Map(this.places.map((p, i) => [p.id, i]));
    const divisionOf = new Int16Array(this.places.length).fill(-1);
    rows.forEach((r, i) => {
      if (r.tier === 'district' && r.division_id) divisionOf[i] = this.indexOf.get(r.division_id) ?? -1;
    });
    this.tree = { size: this.places.length, divisionOf, national: this.indexOf.get('BD') ?? -1 };
  }

  static async load(version: string): Promise<MapData> {
    const rows = await sql<PlaceRow[]>`
      select place_id, tier, parent_id, district_id, division_id, name_bn, name_en, population, has_outline,
             status = 'current' as current,
             st_xmin(bbox) as xmin, st_ymin(bbox) as ymin, st_xmax(bbox) as xmax, st_ymax(bbox) as ymax,
             st_x(centre) as cx, st_y(centre) as cy
        from pub.place
       order by place_id`;
    return new MapData(version, rows);
  }

  /** The rows of one feed stage, read once (concurrent callers share the read). */
  stageRows(stage: StageKey): Promise<StageRows> {
    let rows = this.stages.get(stage);
    if (!rows) {
      rows = this.readStage(stage);
      this.stages.set(stage, rows);
      rows.catch(() => this.stages.delete(stage));
    }
    return rows;
  }

  private async readStage(stage: StageKey): Promise<StageRows> {
    const parts: WorkPlaceRow[][] = [];
    let length = 0;
    // In batches: the largest stage has 738,000 rows, too many to hold as objects at once.
    await sql<WorkPlaceRow[]>`
      select wp.work_id::float8 as w, wp.district_id as d, wp.upazila_id as u, wp.union_id as n,
             (wp.sort_date - date '1970-01-01') as s, w.work_type as t, w.fiscal_year as f, w.value_taka::float8 as v,
             -- no site left to find (the live map's "Find it"): drawn, or a purchase, which has no site
             (coalesce(w.best_precision <= 2, false) or w.site_kind is not distinct from 'purchase') as x
        from pub.work_place wp join pub.work w on w.work_id = wp.work_id
       where wp.stage = ${stage}
       order by wp.work_id`.cursor(20_000, (batch) => {
      parts.push(batch);
      length += batch.length;
    });
    const out = emptyStageRows(length);
    const place = (id: string | null) => (id === null ? -1 : (this.indexOf.get(id) ?? -1));
    let i = 0;
    for (const batch of parts) {
      for (const r of batch) {
        out.work[i] = r.w;
        out.district[i] = place(r.d);
        out.upazila[i] = place(r.u);
        out.union[i] = place(r.n);
        if (r.s !== null) out.sortDay[i] = r.s;
        out.type[i] = workTypeIndex(r.t);
        const m = r.f ? /^(\d{4})-\d{2}$/.exec(r.f) : null;
        if (m) out.fy[i] = Number(m[1]);
        if (r.v !== null) out.value[i] = r.v;
        if (r.x) out.settled[i] = 1;
        i++;
      }
    }
    return out;
  }

  /** Works per place for one stage and the filters' work conditions, remembered. */
  async stageCounts(stage: StageKey, filters: FeedFilters, clock: FeedClock): Promise<Counts> {
    const work = { workTypes: filters.workTypes, fyFrom: filters.fyFrom, fyTo: filters.fyTo, minTaka: filters.minTaka, maxTaka: filters.maxTaka };
    // Only the open tenders depend on the day (closing today or later), as in the feed.
    const key = `${stage}|${stage === 'tender_open' ? clock.today : ''}|${JSON.stringify(work)}`;
    const hit = this.counted.get(key);
    if (hit) {
      this.counted.delete(key);
      this.counted.set(key, hit);
      return hit;
    }
    const rows = await this.stageRows(stage);
    const keep = rowFilter(work, stage === 'tender_open' ? { fromDay: dayNumber(clock.today) } : {});
    const counts = countRows(rows, this.tree, keep, emptyCounts(this.tree.size));
    this.counted.set(key, counts);
    while (this.counted.size > COUNT_CACHE) this.counted.delete(this.counted.keys().next().value as string);
    return counts;
  }

  /** Works per place for the map's stages (src/lib/map/metric.ts) and filters. */
  async counts(filters: FeedFilters, clock: FeedClock): Promise<Counts> {
    const parts = await Promise.all(mapStages(filters).map((stage) => this.stageCounts(stage, filters, clock)));
    return parts.reduce((a, b) => addCounts(a, b));
  }

  /** A place's value for a metric. */
  value(counts: Counts, place: number, metric: Metric): number | null {
    if (metric === 'works') return counts.n[place];
    if (metric === 'taka') return takaOf(counts, place);
    return perPersonOf(counts, place, this.places[place].population);
  }

  /** The places a zoom tier draws: current ones with an outline. */
  zoomTierPlaces(tier: ZoomTier): number[] {
    const tiers = ZOOM_TIER_PLACES[tier] as readonly string[];
    const out: number[] = [];
    this.places.forEach((p, i) => {
      if (p.current && p.hasOutline && tiers.includes(p.tier)) out.push(i);
    });
    return out;
  }

  /** The classes of the shading for every zoom tier and metric (the tiles and the legend share them). */
  async legend(filters: FeedFilters, clock: FeedClock): Promise<Legend> {
    const key = `${clock.today}|${JSON.stringify(filters)}`;
    const hit = this.scales.get(key);
    if (hit) return hit;
    const counts = await this.counts(filters, clock);
    const tiers = {} as Legend['tiers'];
    for (const tier of ZOOM_TIERS) {
      const places = this.zoomTierPlaces(tier);
      tiers[tier] = {} as Record<Metric, Scale>;
      for (const metric of METRICS) tiers[tier][metric] = buildScale(places.map((p) => this.value(counts, p, metric)));
    }
    const legend = { version: this.version, tiers };
    this.scales.set(key, legend);
    while (this.scales.size > COUNT_CACHE) this.scales.delete(this.scales.keys().next().value as string);
    return legend;
  }

  async placeNow(placeId: string, filters: FeedFilters, clock: FeedClock): Promise<PlaceNow | null> {
    const i = this.indexOf.get(placeId);
    if (i === undefined) return null;
    const stages = mapStages(filters);
    const parts = await Promise.all(stages.map((stage) => this.stageCounts(stage, filters, clock)));
    const total = parts.reduce((a, b) => addCounts(a, b));
    return {
      n: total.n[i],
      taka: takaOf(total, i),
      perPerson: perPersonOf(total, i, this.places[i].population),
      byStage: stages.map((stage, k) => ({ stage, n: parts[k].n[i] })),
    };
  }
}

/* ───────────────────────── the current version, shared by every request ───────────────────────── */

declare global {
  // Shared by the route handlers and the pages, which a development server may load separately.
  var __deshmapMapData: { version: string; data: Promise<MapData> } | undefined;
}

/** The map data of the current version (read again after a rebuild or an hourly update). */
export async function getMapData(): Promise<MapData> {
  const version = await mapDataVersion();
  const held = globalThis.__deshmapMapData;
  if (held && held.version === version) return held.data;
  const data = MapData.load(version);
  globalThis.__deshmapMapData = { version, data };
  data.catch(() => {
    if (globalThis.__deshmapMapData?.data === data) globalThis.__deshmapMapData = undefined;
  });
  return data;
}

export function mapClock(now?: Date): FeedClock {
  return feedClock(now);
}

/** The shading classes for the map route (passed to the legend and used by the tiles). */
export async function mapLegend(filters: FeedFilters, now?: Date): Promise<Legend> {
  return (await getMapData()).legend(filters, mapClock(now));
}

/** A place's works now, as its chip counts them. */
export async function placeNow(placeId: string, filters: FeedFilters, now?: Date): Promise<PlaceNow | null> {
  return (await getMapData()).placeNow(placeId, filters, mapClock(now));
}
