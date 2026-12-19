// The camera's tile against the live `pub` (read only): it holds exactly the works the map's works
// tiles draw there for the camera's stages (P1/P2 in the tile, every stage but cancelled), never a P3-P6 work, each work's
// card fields as the feed's card says, and the union counts the place tiles give the live map.
// The tile is picked from the data (the busiest one), so a rebuild does not break the test.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from '@/lib/db';
import { loadCards } from '@/lib/data/card';
import { feedClock } from '@/lib/data/sections';
import { CAMERA_STAGES, CAMERA_ZOOM, tileOf } from '../camera-tile';
import { cameraTile } from './camera';
import { getMapData } from './data';
import { workConditions } from './tiles';

const clock = feedClock();
let x = 0;
let y = 0;

beforeAll(async () => {
  const [row] = await sql<{ lng: number; lat: number }[]>`
    select st_x(st_pointonsurface(wp.geom)) as lng, st_y(st_pointonsurface(wp.geom)) as lat
      from pub.work_place wp where wp.precision = 1 and wp.stage = 'under_way'
     group by 1, 2 order by count(*) desc limit 1`;
  [x, y] = tileOf([row.lng, row.lat]);
});

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe('camera tile', () => {
  it('holds the works the map draws there in the camera\'s stages, with their cards, and nothing without a pin or a line', async () => {
    const tile = await cameraTile(x, y, clock);
    const expected = await sql<{ work_id: string; rid: string }[]>`
      with env as (select st_transform(st_tileenvelope(${CAMERA_ZOOM}, ${x}, ${y}), 4326) as e)
      select distinct wp.work_id::text as work_id, w.anchor_record_id as rid
        from env, pub.work_place wp join pub.work w on w.work_id = wp.work_id
       where wp.geom && env.e and wp.precision in (1, 2) and ${workConditions({ stages: [...CAMERA_STAGES] }, clock)}`;
    expect(tile.works.some((w) => w.st === 'cancelled')).toBe(false);
    expect(tile.works.length).toBeGreaterThan(0);
    expect(new Set(tile.works.map((w) => w.rid))).toEqual(new Set(expected.map((e) => e.rid)));
    for (const w of tile.works) expect((w.pts?.length ?? 0) + (w.lines?.length ?? 0)).toBeGreaterThan(0);

    // Every position in it is one of the work's own P1/P2 places (to 5 decimals), never anything coarser.
    const sample = tile.works.filter((w) => w.pts).slice(0, 20);
    for (const w of sample) {
      const rows = await sql<{ lng: number; lat: number; precision: number }[]>`
        select st_x(wp.geom) as lng, st_y(wp.geom) as lat, wp.precision
          from pub.work_place wp join pub.work wk on wk.work_id = wp.work_id
         where wk.anchor_record_id = ${w.rid} and wp.precision = 1`;
      for (const [lng, lat] of w.pts!) expect(rows.some((r) => Math.abs(r.lng - lng) < 1e-5 && Math.abs(r.lat - lat) < 1e-5)).toBe(true);
    }

    // The card fields are the feed card's.
    const first = expected.find((e) => e.rid === tile.works[0].rid)!;
    const [card] = await loadCards([{ workId: first.work_id, stage: tile.works[0].st }], clock.today);
    expect(tile.works[0]).toMatchObject({ st: card.stage, wt: card.workType, hb: card.headlineBn, he: card.headlineEn, v: card.valueTaka, d: card.keyDate });
  });

  it('gives each union of the tile the counts of its chip and of "Find it"', async () => {
    const tile = await cameraTile(x, y, clock);
    const data = await getMapData();
    const counts = await data.counts({}, clock);
    const findIt = await data.counts({ stages: [...CAMERA_STAGES] }, clock);
    expect(tile.areas.length).toBeGreaterThan(0);
    for (const a of tile.areas) {
      const i = data.places.findIndex((p) => p.id === a.id);
      expect(a.nw).toBe(counts.n[i]);
      expect(a.nx).toBe(findIt.n[i] - findIt.settled[i]);
    }
  });
});
