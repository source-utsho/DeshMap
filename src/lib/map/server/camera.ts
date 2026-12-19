// The camera view's tile (src/lib/map/camera-tile.ts): every work the map draws now as a pin or a
// road line inside one zoom-12 tile, with what its card says, and the tile's union-tier places
// with the counts the map's chips use. Same conditions as the works tiles (workConditions), with the
// camera's own stages (CAMERA_STAGES: all but cancelled) instead of the map's default "works now".

import 'server-only';
import { sql } from '@/lib/db';
import { loadCards } from '@/lib/data/card';
import type { FeedClock } from '@/lib/data/sections';
import type { LngLat } from '@/lib/map/config';
import { BASIS_SQL, type Basis } from '@/lib/loc/how';
import { CAMERA_STAGES, CAMERA_ZOOM, shortTitle, type CameraArea, type CameraTile, type CameraWork } from '../camera-tile';
import { bboxesIntersect, tileBBox } from '../tiers';
import { getMapData } from './data';
import { workConditions } from './tiles';

/** About 3 m: a road line keeps its shape at walking distance, at a fraction of its points. */
const LINE_SIMPLIFY_DEG = 0.00003;

interface Row {
  work_id: string;
  stage: string;
  precision: number;
  bs: Basis;
  g: string;
}

type Geo = { type: 'Point'; coordinates: LngLat } | { type: 'LineString'; coordinates: LngLat[] } | { type: 'MultiLineString'; coordinates: LngLat[][] };

export async function cameraTile(x: number, y: number, clock: FeedClock): Promise<CameraTile> {
  const cond = workConditions({ stages: [...CAMERA_STAGES] }, clock);
  const rows = await sql<Row[]>`
    with env as (select st_transform(st_tileenvelope(${CAMERA_ZOOM}, ${x}, ${y}), 4326) as e)
    select wp.work_id::text as work_id, wp.stage, wp.precision, ${sql.unsafe(BASIS_SQL)} as bs,
           st_asgeojson(case when wp.precision = 2 then st_simplify(wp.geom, ${LINE_SIMPLIFY_DEG}) else wp.geom end, 5) as g
      from env, pub.work_place wp join pub.work w on w.work_id = wp.work_id
     where wp.geom && env.e and wp.precision in (1, 2) and ${cond}
     order by wp.work_id, wp.precision`;

  // One card per work; a work with several sites or stretches keeps them all (the nearest counts).
  const byWork = new Map<string, { stage: string; bs: Basis; pts: LngLat[]; lines: LngLat[][] }>();
  for (const row of rows) {
    const geo = JSON.parse(row.g) as Geo;
    let w = byWork.get(row.work_id);
    if (!w) byWork.set(row.work_id, (w = { stage: row.stage, bs: row.bs, pts: [], lines: [] }));
    if (geo.type === 'Point') w.pts.push(geo.coordinates);
    else if (geo.type === 'LineString') w.lines.push(geo.coordinates);
    else if (geo.type === 'MultiLineString') w.lines.push(...geo.coordinates);
  }
  const ids = [...byWork.keys()];
  const cards = await loadCards(
    ids.map((workId) => ({ workId, stage: byWork.get(workId)!.stage })),
    clock.today,
  );
  const works: CameraWork[] = cards.map((c) => {
    const w = byWork.get(c.workId)!;
    return {
      rid: c.recordId,
      st: c.stage,
      wt: c.workType,
      bs: w.bs,
      hb: c.headlineBn,
      he: c.headlineEn,
      ti: shortTitle(c.title),
      v: c.valueTaka,
      vk: c.valueKind,
      d: c.keyDate,
      ...(w.pts.length ? { pts: w.pts } : {}),
      ...(w.lines.length ? { lines: w.lines } : {}),
    };
  });

  const data = await getMapData();
  // The tray's "works here" are the map's; its "Find it" count is the camera's stages, as the list's.
  const [counts, findIt] = await Promise.all([data.counts({}, clock), data.counts({ stages: [...CAMERA_STAGES] }, clock)]);
  const box = tileBBox(CAMERA_ZOOM, x, y);
  const areas: CameraArea[] = data
    .zoomTierPlaces('union')
    .filter((i) => {
      const b = data.places[i].bbox;
      return b !== null && bboxesIntersect(b, box);
    })
    .map((i) => ({ id: data.places[i].id, nw: counts.n[i], nx: findIt.n[i] - findIt.settled[i] }));

  return { works, areas };
}
