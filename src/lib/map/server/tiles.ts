// DeshMap's own vector tiles, cut by PostGIS (ST_AsMVT): the shaded places with their count chips,
// and the works that have an exact place (P1 pins) or a road (P2 lines). docs/SPEC.md §1,
// docs/DESIGN.md "The map"; property names in src/lib/map/tile-schema.ts.
//
// Location honesty (CLAUDE.md): only precision 1 is ever a point and only precision 2 a line. An
// "about here" marker (its own layer, never in "pins") is a list's own point of the institution a
// work names, for works drawn no more exactly (docs/specs/about-here/SPEC.md). A place's chip stands at `place.centre`, a point inside its outline chosen for labels — never a
// work's position.

import 'server-only';
import type { Fragment } from 'postgres';
import { sql, type Sql } from '@/lib/db';
import { NO_ABOUT, type AboutSource } from '@/lib/data/about';
import type { FeedFilters } from '@/lib/data/filters';
import type { FeedClock } from '@/lib/data/sections';
import { formatCount, formatTaka } from '@/lib/format';
import type { Lang } from '@/lib/i18n/lang';
import { t } from '@/lib/i18n/messages';
import { ABOUT_LISTS, ABOUT_MIN_ZOOM } from '@/lib/loc/about';
import { BASIS_SQL } from '@/lib/loc/how';
import { CAMERA_STAGES } from '../camera-tile';
import { rampOf } from '../choropleth';
import { mapStages, METRICS, type Metric } from '../metric';
import { encodeBBox, labelProp, rampProp, SOURCE_LAYER } from '../tile-schema';
import { bboxesIntersect, growBBox, outlineColumn, simplifyTolerance, tileBBox, zoomTier, PLACES_MAX_ZOOM, PLACES_MIN_ZOOM, WORKS_MAX_ZOOM, WORKS_MIN_ZOOM } from '../tiers';
import { getMapData, type MapData } from './data';

const EXTENT = 4096;
/** Polygons and lines reach this far past the tile edge, so neighbouring tiles join without seams. */
const BUFFER = 64;

/* ───────────────────────── chip words ───────────────────────── */

/** "৪২টি কাজ" / "42 works"; past a thousand, "১২.৩ হাজার কাজ". Empty = no chip. */
export function chipText(metric: Metric, value: number | null, lang: Lang): string {
  if (value === null || !(value > 0)) return '';
  if (metric === 'works') {
    if (value < 1000) return t(lang, 'map.chip.works', { n: value });
    return t(lang, 'map.chip.worksMany', { n: formatCount(value, lang, { compact: true, shortUnit: true }) });
  }
  if (metric === 'taka') return formatTaka(value, lang);
  return t(lang, 'map.chip.perPerson', { taka: formatTaka(value, lang) });
}

/* ───────────────────────── places ───────────────────────── */

/**
 * The places of the zoom's tier that reach into the tile, each with its ramp step for every metric
 * (classes from the legend of these filters), its name and the words of its chip in `lang`.
 */
export async function placesTile(z: number, x: number, y: number, filters: FeedFilters, clock: FeedClock, lang: Lang): Promise<Uint8Array> {
  if (z < PLACES_MIN_ZOOM) return new Uint8Array();
  const data = await getMapData();
  const tier = zoomTier(Math.min(z, PLACES_MAX_ZOOM));
  const box = growBBox(tileBBox(z, x, y), BUFFER / EXTENT);
  const picked = data.zoomTierPlaces(tier).filter((i) => {
    const b = data.places[i].bbox;
    return b !== null && bboxesIntersect(b, box);
  });
  if (picked.length === 0) return new Uint8Array();

  // The live map reads a union's numbers on the phone (src/lib/map/tile-schema.ts): only at its tier.
  // "Find it" asks about the camera's stages whatever the map's filters (src/lib/data/capture.ts).
  const live = tier === 'union';
  const [counts, legend, findIt] = await Promise.all([
    data.counts(filters, clock),
    data.legend(filters, clock),
    live ? data.counts({ stages: [...CAMERA_STAGES] }, clock) : null,
  ]);
  const c = { id: [] as string[], nm: [] as string[], bb: [] as string[], cw: [] as number[], ct: [] as number[], cp: [] as number[], lw: [] as string[], lt: [] as string[], lp: [] as string[], nw: [] as (number | null)[], nx: [] as (number | null)[] };
  for (const i of picked) {
    const place = data.places[i];
    c.id.push(place.id);
    c.nw.push(live ? counts.n[i] : null);
    c.nx.push(findIt ? findIt.n[i] - findIt.settled[i] : null);
    c.nm.push(lang === 'bn' ? place.nameBn : place.nameEn);
    c.bb.push(encodeBBox(place.bbox));
    for (const metric of METRICS) {
      const value = data.value(counts, i, metric);
      (c[rampProp(metric) as 'cw'] as number[]).push(rampOf(legend.tiers[tier][metric], value));
      (c[labelProp(metric) as 'lw'] as string[]).push(chipText(metric, value, lang));
    }
  }

  const outline = outlineColumn(z);
  const column = outline === 'geom_z6' ? sql`p.geom_z6` : outline === 'geom_z9' ? sql`p.geom_z9` : sql`p.geom`;
  const tolerance = simplifyTolerance(z);
  const geom = tolerance > 0 ? sql`st_simplify(${column}, ${tolerance}, true)` : column;
  const [row] = await sql<{ tile: Uint8Array | null }[]>`
    with v as (
      select * from unnest(${c.id}::text[], ${c.nm}::text[], ${c.bb}::text[], ${c.cw}::int[], ${c.ct}::int[], ${c.cp}::int[],
                           ${c.lw}::text[], ${c.lt}::text[], ${c.lp}::text[], ${c.nw}::int[], ${c.nx}::int[])
             as v(id, nm, bb, cw, ct, cp, lw, lt, lp, nw, nx)
    ),
    env as (select st_tileenvelope(${z}, ${x}, ${y}) as e, st_transform(st_tileenvelope(${z}, ${x}, ${y}), 4326) as e4326)
    select coalesce((
             select st_asmvt(a, ${SOURCE_LAYER.places}, ${EXTENT}, 'geom') from (
               select v.id, p.tier as t, v.nm, v.bb, v.cw, v.ct, v.cp, v.nw, v.nx,
                      st_asmvtgeom(st_transform(${geom}, 3857), env.e, ${EXTENT}, ${BUFFER}, true) as geom
                 from v join pub.place p on p.place_id = v.id cross join env) a
            where a.geom is not null), ''::bytea)
        || coalesce((
             select st_asmvt(b, ${SOURCE_LAYER.labels}, ${EXTENT}, 'geom') from (
               select v.id, p.tier as t, v.cw, v.ct, v.cp, nullif(v.lw, '') as lw, nullif(v.lt, '') as lt, nullif(v.lp, '') as lp,
                      st_asmvtgeom(st_transform(p.centre, 3857), env.e, ${EXTENT}, 0, false) as geom
                 from v join pub.place p on p.place_id = v.id cross join env
                where p.centre is not null and st_intersects(p.centre, env.e4326)) b
            where b.geom is not null), ''::bytea) as tile`;
  return row?.tile ?? new Uint8Array();
}

/* ───────────────────────── works with an exact place or a road ───────────────────────── */

/**
 * The feed's conditions for the map's stages and filters, on `wp` (work_place) and `w` (work):
 * an open tender only from its closing day on (sections.ts), and the type, year and value of the work.
 */
export function workConditions(filters: FeedFilters, clock: FeedClock): Fragment {
  const stages = mapStages(filters);
  const others = stages.filter((s) => s !== 'tender_open');
  const stage = [
    stages.includes('tender_open') ? sql`(wp.stage = 'tender_open' and wp.sort_date >= ${clock.today}::date)` : null,
    others.length ? sql`wp.stage = any(${others as string[]}::text[])` : null,
  ].filter((f): f is Fragment => f !== null);
  const work = [
    filters.workTypes?.length ? sql`w.work_type = any(${filters.workTypes as string[]}::text[])` : null,
    filters.fyFrom ? sql`w.fiscal_year >= ${filters.fyFrom}` : null,
    filters.fyTo ? sql`w.fiscal_year <= ${filters.fyTo}` : null,
    filters.minTaka !== undefined ? sql`w.value_taka >= ${filters.minTaka}` : null,
    filters.maxTaka !== undefined ? sql`w.value_taka <= ${filters.maxTaka}` : null,
  ].filter((f): f is Fragment => f !== null);
  return sql`(${sql` or `.join(stage)}) ${work.length ? sql`and ${sql` and `.join(work)}` : sql``}`;
}

/**
 * The "about here" markers of a tile, or null when none may show. The stage and "drawn exactly" are
 * read live from work_place, not copied into work_about: the hourly update changes both, and a
 * marker must go the moment its work gets a pin or a line. Thin: ABOUT_PROPS and the point.
 */
function aboutLayer(z: number, about: AboutSource, cond: Fragment): Fragment | null {
  if (about.kind === 'none' || z < ABOUT_MIN_ZOOM) return null;
  // work_id is cast so that a table keyed by the id as text (docs/specs/about-here/PLAN.md §3) joins too.
  const markers =
    about.kind === 'table'
      ? sql`(select work_id::bigint as work_id, part, list, geom from pub.work_about)`
      : sql`(select f.work_id, f.part, f.list, st_setsrid(st_makepoint(f.lon, f.lat), 4326) as geom
               from unnest(${about.rows.map((r) => r.workId)}::text[]::bigint[], ${about.rows.map((r) => r.part)}::int[], ${about.rows.map((r) => r.list)}::text[],
                           ${about.rows.map((r) => r.lon)}::float8[], ${about.rows.map((r) => r.lat)}::float8[]) as f(work_id, part, list, lon, lat))`;
  return sql`
    coalesce((
      select st_asmvt(a, ${SOURCE_LAYER.about}, ${EXTENT}, 'geom') from (
        select w.anchor_record_id as rid, wp.stage as st, w.work_type as wt, m.list as ls,
               st_asmvtgeom(st_transform(m.geom, 3857), env.e, ${EXTENT}, ${BUFFER}, true) as geom
          from env, ${markers} m join pub.work w on w.work_id = m.work_id join pub.work_place wp on wp.work_id = m.work_id and wp.seq = 1
         where m.geom && env.e4326 and m.list = any(${[...ABOUT_LISTS]}::text[]) and ${cond}
           and not exists (select 1 from pub.work_place d where d.work_id = m.work_id and d.precision <= 2)
         order by m.work_id, m.part) a
     where a.geom is not null), ''::bytea)`;
}

/** `about` comes from aboutSource(); left out, a tile has no markers. `db`: a test's own transaction. */
export async function worksTile(z: number, x: number, y: number, filters: FeedFilters, clock: FeedClock, about: AboutSource = NO_ABOUT, db: Sql = sql): Promise<Uint8Array> {
  if (z < WORKS_MIN_ZOOM || z > WORKS_MAX_ZOOM + 8) return new Uint8Array();
  const cond = workConditions(filters, clock);
  const layer = (name: string, precision: number) => sql`
    coalesce((
      select st_asmvt(a, ${name}, ${EXTENT}, 'geom', 'fid') from (
        select wp.work_id as fid, w.anchor_record_id as rid, wp.stage as st, w.work_type as wt, ${sql.unsafe(BASIS_SQL)} as bs,
               st_asmvtgeom(st_transform(wp.geom, 3857), env.e, ${EXTENT}, ${BUFFER}, true) as geom
          from env, pub.work_place wp join pub.work w on w.work_id = wp.work_id
         where wp.geom && env.e4326 and wp.precision = ${precision} and ${cond}
         order by wp.work_id) a
     where a.geom is not null), ''::bytea)`;
  const marks = aboutLayer(z, about, cond);
  const [row] = await db<{ tile: Uint8Array | null }[]>`
    with env as (
      select st_tileenvelope(${z}, ${x}, ${y}) as e,
             st_transform(st_tileenvelope(${z}, ${x}, ${y}, margin => ${BUFFER / EXTENT}), 4326) as e4326)
    select ${layer(SOURCE_LAYER.roads, 2)} ${marks ? sql`|| ${marks}` : sql``} || ${layer(SOURCE_LAYER.pins, 1)} as tile`;
  return row?.tile ?? new Uint8Array();
}

export type { MapData };
