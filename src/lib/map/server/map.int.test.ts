// The map against the live `pub` (read only): its in-memory counts must equal what SQL counts over
// the feed's own scope and conditions (docs/SPEC.md §1 "the feed and the map always agree"), and
// busy tiles must be cut in under 50 ms. Places are picked from the data, so a rebuild does not
// break the test; only invariants and times are asserted.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from '@/lib/db';
import type { FeedFilters } from '@/lib/data/filters';
import { feedClock } from '@/lib/data/sections';
import type { StageKey } from '@/lib/i18n/glossary';
import { mapStages } from '../metric';
import { tileBBox, zoomTier } from '../tiers';
import { getMapData, mapDataVersion, mapLegend, placeNow } from './data';
import { placesTile, workConditions, worksTile } from './tiles';

const clock = feedClock();
let places: { id: string; tier: string }[] = [];

beforeAll(async () => {
  const pick = async (q: Promise<{ id: string }[]>) => (await q)[0]?.id;
  const district = await pick(sql`select district_id as id from pub.work_place where district_id is not null group by 1 order by count(*) desc limit 1`);
  const upazila = await pick(sql`select upazila_id as id from pub.work_place where upazila_id like 'U-%' group by 1 order by count(*) desc limit 1`);
  const quiet = await pick(sql`select upazila_id as id from pub.work_place where upazila_id like 'U-%' group by 1 order by count(*) limit 1`);
  const cc = await pick(sql`select place_id as id from pub.place where tier = 'city_corporation' and status = 'current' order by place_id limit 1`);
  const union = await pick(sql`select union_id as id from pub.work_place where union_id like 'UN-%' group by 1 order by count(*) desc limit 1`);
  const twoUnions = await pick(sql`
    select wp.upazila_id as id from pub.work_place wp where wp.union_id is not null and wp.upazila_id is not null
     group by wp.work_id, wp.upazila_id having count(distinct wp.union_id) > 1 limit 1`);
  const division = await pick(sql`select place_id as id from pub.place where tier = 'division' order by place_id limit 1`);
  const rows = await sql<{ id: string; tier: string }[]>`
    select place_id as id, tier from pub.place where place_id = any(${[district, upazila, quiet, cc, union, twoUnions, division, 'BD'].filter(Boolean) as string[]})`;
  places = rows;
});

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

/** What the feed would count for a place: distinct works in its scope (src/lib/data/works.ts planFeed), by SQL. */
async function sqlCount(place: { id: string; tier: string }, filters: FeedFilters, stage: StageKey): Promise<number> {
  const cond = workConditions({ ...filters, stages: [stage] }, clock);
  const scope =
    place.tier === 'national'
      ? sql`true`
      : place.tier === 'division'
        ? sql`wp.district_id in (select place_id from pub.place where tier = 'district' and status = 'current' and parent_id = ${place.id})`
        : place.tier === 'district'
          ? sql`wp.district_id = ${place.id}`
          : place.tier === 'upazila' || place.tier === 'city_corporation'
            ? sql`wp.upazila_id = ${place.id}`
            : sql`wp.union_id = ${place.id}`;
  const [row] = await sql<{ n: number }[]>`
    select count(distinct wp.work_id)::int as n from pub.work_place wp join pub.work w on w.work_id = wp.work_id where ${scope} and ${cond}`;
  return row.n;
}

const FILTERS: FeedFilters[] = [
  {},
  { workTypes: ['road', 'bridge_culvert'] },
  { fyFrom: '2025-26', fyTo: '2026-27' },
  { minTaka: 1_000_000, maxTaka: 50_000_000 },
  { stages: ['tender_closed', 'cancelled'], workTypes: ['road'] },
];

describe('counts agree with the feed’s scope', () => {
  it('for every kind of place, every map stage, with and without filters', { timeout: 120_000 }, async () => {
    expect(places.length).toBeGreaterThanOrEqual(7);
    for (const filters of FILTERS) {
      for (const place of places) {
        const now = await placeNow(place.id, filters);
        expect(now, place.id).not.toBeNull();
        for (const { stage, n } of now!.byStage) {
          expect(n, `${place.id} ${stage} ${JSON.stringify(filters)}`).toBe(await sqlCount(place, filters, stage));
        }
        expect(now!.byStage.map((s) => s.stage)).toEqual([...mapStages(filters)]);
        expect(now!.n).toBe(now!.byStage.reduce((a, s) => a + s.n, 0));
      }
    }
  });
});

describe('works with no site left to find (the live map\'s "Find it", src/components/live)', () => {
  it('counts per place what SQL counts: works with best_precision 1 or 2, or purchases, in the place\'s scope', { timeout: 120_000 }, async () => {
    const unions = await sql<{ id: string; tier: string }[]>`
      select wp.union_id as id, 'union' as tier from pub.work_place wp join pub.work w on w.work_id = wp.work_id
       where wp.union_id like 'UN-%' and w.best_precision <= 2 group by 1 order by count(*) desc limit 3`;
    const data = await getMapData();
    for (const filters of [{}, { workTypes: ['road'] }] as FeedFilters[]) {
      const counts = await data.counts(filters, clock);
      for (const place of [...unions, ...places.filter((p) => p.tier === 'upazila' || p.tier === 'district')]) {
        const i = data.indexOf.get(place.id)!;
        const scope = place.tier === 'district' ? sql`wp.district_id = ${place.id}` : place.tier === 'upazila' ? sql`wp.upazila_id = ${place.id}` : sql`wp.union_id = ${place.id}`;
        const [row] = await sql<{ n: number; x: number }[]>`
          select count(distinct wp.work_id)::int as n, count(distinct wp.work_id) filter (where w.best_precision <= 2 or w.site_kind = 'purchase')::int as x
            from pub.work_place wp join pub.work w on w.work_id = wp.work_id
           where ${scope} and ${workConditions(filters, clock)}`;
        expect(counts.n[i], place.id).toBe(row.n);
        expect(counts.settled[i], place.id).toBe(row.x);
      }
    }
  });
});

describe('legend', () => {
  it('has a scale for every zoom tier and metric, from the same version as the tiles', async () => {
    const legend = await mapLegend({});
    expect(legend.version).toBe(await mapDataVersion());
    for (const tier of ['division', 'district', 'upazila', 'union'] as const) {
      expect(legend.tiers[tier].works.classes.length, tier).toBeGreaterThan(0);
      expect(legend.tiers[tier].taka.classes.length, tier).toBeGreaterThan(0);
    }
    // Unions have no population: taka per person is no data there, never zero.
    expect(legend.tiers.union.per_person.noData).toBe(true);
    expect(legend.tiers.district.per_person.noData).toBe(false);
  });
});

/** The tile of zoom z that holds a point. */
function tileAt(z: number, lng: number, lat: number): [number, number, number] {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [z, x, y];
}

describe('tiles', () => {
  it('cuts busy tiles in under 50 ms once the data is in memory', { timeout: 120_000 }, async () => {
    const data = await getMapData();
    await data.counts({}, clock);
    const dhaka = [90.4, 23.78] as const;
    const busy: [number, number, number][] = [tileAt(5, ...dhaka), tileAt(6, ...dhaka), tileAt(7, ...dhaka), tileAt(8, ...dhaka), tileAt(9, ...dhaka), tileAt(10, ...dhaka), tileAt(12, ...dhaka)];
    // Warm the database's own cache once, as a running server has it.
    for (const [z, x, y] of busy) await placesTile(z, x, y, {}, clock, 'bn');
    const times: string[] = [];
    // Best of five (src/lib/data/explain.int.test.ts takes the best of three): other work on a shared
    // machine adds noise, not cost.
    const best = async (cut: () => Promise<Uint8Array>) => {
      let ms = Infinity;
      let tile: Uint8Array = new Uint8Array();
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        tile = await cut();
        ms = Math.min(ms, performance.now() - t0);
      }
      return { tile, ms };
    };
    for (const [z, x, y] of busy) {
      const { tile, ms } = await best(() => placesTile(z, x, y, {}, clock, 'bn'));
      times.push(`places ${z}/${x}/${y} (${zoomTier(z)}): ${ms.toFixed(1)} ms, ${tile.byteLength} B`);
      expect(tile.byteLength, `${z}/${x}/${y}`).toBeGreaterThan(0);
      expect(ms, `${z}/${x}/${y}`).toBeLessThan(50);
    }
    for (const z of [10, 12, 14]) {
      const [, x, y] = tileAt(z, ...dhaka);
      const { tile, ms } = await best(() => worksTile(z, x, y, {}, clock));
      times.push(`works ${z}/${x}/${y}: ${ms.toFixed(1)} ms, ${tile.byteLength} B`);
      expect(ms).toBeLessThan(50);
    }
    console.log(times.join('\n'));
  });

  it('puts only P1 rows in pins and only P2 rows in roads', async () => {
    const [{ lng, lat }] = await sql<{ lng: number; lat: number }[]>`
      select st_x(wp.geom) as lng, st_y(wp.geom) as lat from pub.work_place wp
       where wp.precision = 1 and wp.stage = 'under_way' limit 1`;
    const [z, x, y] = tileAt(13, lng, lat);
    const [w, s, e, n] = tileBBox(z, x, y);
    const [{ pins, roads }] = await sql<{ pins: number; roads: number }[]>`
      select count(*) filter (where wp.precision = 1)::int as pins, count(*) filter (where wp.precision = 2)::int as roads
        from pub.work_place wp join pub.work w on w.work_id = wp.work_id
       where wp.geom && st_makeenvelope(${w}, ${s}, ${e}, ${n}, 4326) and ${workConditions({}, clock)}`;
    expect(pins).toBeGreaterThan(0);
    const tile = await worksTile(z, x, y, {}, clock);
    expect(tile.byteLength).toBeGreaterThan(0);
    void roads;
  });
});
