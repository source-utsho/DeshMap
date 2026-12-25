// "About here" markers (docs/specs/about-here): rows of pub.work_about (etl/build/65_about_here.sql).
// One question, aboutSource(), decides whether any may show, for the tiles and the pages alike: the
// switch DESHMAP_ABOUT_HERE is on, the gate agent_site_about is open, and the table is there. The
// table exists from the first nightly build with step 65; a missing table, or a missing gate row
// (migration 312 not applied), is "none", never an error. The gate is asked here as well as by the
// build, so closing it hides the markers at once, not at the next build.

import 'server-only';
import { sql, type Sql } from '@/lib/db';
import { ABOUT_GATE, ABOUT_LISTS, isAboutList, type AboutList } from '@/lib/loc/about';
import { aboutHere } from '@/lib/switches';
import { aboutFixture, type AboutFixtureRow } from './about-fixture';

type Env = Record<string, string | undefined>;

/** Where markers come from now. `tag` differs whenever a tile cut from it could: it goes in cache keys. */
export type AboutSource = { kind: 'none'; tag: '' } | { kind: 'table'; tag: string } | { kind: 'fixture'; tag: string; rows: AboutFixtureRow[] };

export const NO_ABOUT: AboutSource = { kind: 'none', tag: '' };

/** undefined_table / invalid_schema_name. */
export function isMissingTable(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === '42P01' || code === '3F000';
}

/**
 * Asked anew each time, never remembered: one small query, made only while the switch is on, and a
 * remembered "missing" would outlive the build that makes the table.
 */
export async function aboutSource(env: Env = process.env, db: Sql = sql): Promise<AboutSource> {
  if (!aboutHere(env)) return NO_ABOUT;
  const fixture = await aboutFixture(env);
  if (fixture) return { kind: 'fixture', tag: `fixture-${fixture.hash}`, rows: fixture.rows };
  const [ready] = await db<{ gates: string | null; markers: string | null }[]>`
    select to_regclass('app.loc_gate')::oid::text as gates, to_regclass('pub.work_about')::oid::text as markers`;
  if (!ready?.gates || !ready.markers) return NO_ABOUT;
  const [gate] = await db<{ enabled: boolean }[]>`select enabled from app.loc_gate where method = ${ABOUT_GATE}`;
  return gate?.enabled === true ? { kind: 'table', tag: `about-${ready.markers}` } : NO_ABOUT;
}

/** A marker of a work, as its page may show it: no feature id, no list record id, no reader's label. */
export interface AboutMark {
  part: number;
  nParts: number;
  list: AboutList;
  licence: string;
  /** [lon, lat], the list's own point. For drawing only, never as text. */
  point: [number, number];
  /** The institution as the list gives it. */
  nameEn: string | null;
  nameBn: string | null;
  kind: string | null;
  unionName: string | null;
  upazilaName: string | null;
  unionNameBn: string | null;
  upazilaNameBn: string | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

function markOf(r: { part: number; nParts: number; list: string; licence: string; lon: number; lat: number; feature: unknown }): AboutMark | null {
  if (!isAboutList(r.list)) return null;
  const f = (r.feature ?? {}) as Record<string, unknown>;
  return {
    part: r.part,
    nParts: r.nParts,
    list: r.list,
    licence: r.licence,
    point: [Number(r.lon), Number(r.lat)],
    nameEn: str(f.name_en),
    nameBn: str(f.name_bn),
    kind: str(f.kind),
    unionName: str(f.union),
    upazilaName: str(f.upazila),
    unionNameBn: str(f.union_bn),
    upazilaNameBn: str(f.upazila_bn),
  };
}

/**
 * The markers of one work (`pub.work.work_id`), in the order its title names the institutions. Empty
 * unless markers may show, and for a work drawn as a pin or a line, whenever it got it.
 */
export async function getAboutForWork(workId: string, env: Env = process.env, db: Sql = sql): Promise<AboutMark[]> {
  const about = await aboutSource(env, db);
  if (about.kind === 'none') return [];
  let rows: Parameters<typeof markOf>[0][];
  if (about.kind === 'fixture') {
    rows = about.rows.filter((r) => r.workId === workId).sort((a, b) => a.part - b.part);
    if (rows.length === 0) return [];
    const [drawn] = await db`select 1 from pub.work_place where work_id = ${workId} and precision <= 2 limit 1`;
    if (drawn) return [];
  } else {
    try {
      rows = await db<Parameters<typeof markOf>[0][]>`
        select a.part, a.n_parts as "nParts", a.list, a.licence, st_x(a.geom) as lon, st_y(a.geom) as lat, a.how -> 'feature' as feature
          from pub.work_about a
         where a.work_id::bigint = ${workId}::bigint and a.list = any(${[...ABOUT_LISTS]}::text[])
           and not exists (select 1 from pub.work_place d where d.work_id = a.work_id::bigint and d.precision <= 2)
         order by a.part`;
    } catch (error) {
      // the table went between the two queries (see the head of this file)
      if (isMissingTable(error)) return [];
      throw error;
    }
  }
  return rows.map(markOf).filter((m): m is AboutMark => m !== null);
}
