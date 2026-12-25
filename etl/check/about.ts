// The nightly checks of the "about here" markers (docs/specs/about-here/SPEC.md section 5, PLAN.md "The
// nightly checks"), run by reconcile.ts and, each against a planted bad row, by
// src/lib/loc/about.int.test.ts. They read the published rows again from the records, the readers'
// answers and the gazetteer, not through etl.about_rows or the build's bld tables, so that a mistake
// there shows here.

type Row = Record<string, unknown>;
type Query = (sql: string) => Promise<Row[]>;
type Add = (name: string, deshmap: number | string, expected: number | string, ok: boolean, note?: string) => void;

/** `sql` counts the bad rows of schema `s`. `needs`: without these it cannot be read, and every marker is bad. */
export type AboutCheck = { label: string; sql: (s: string) => string; needs?: string[] };

const GATE = `from app.loc_gate g where g.method = 'agent_site_about'`;
// What two readers agreed on, on the current hash of each item. (Materialized: the planner takes the
// function for 1,000 rows and would run it again for each marker.)
const AGREED = (s: string) => `agreed as materialized (
      select d.record_id, d.part, d.feature_id, d.labels from etl.loc_decisions('${s}.loc_candidate') d
       where d.task = 'site' and d.status = 'accepted' and d.feature_id is not null)`;

export const ABOUT_CHECKS: AboutCheck[] = [
  {
    label: 'about-here markers while the about-here gate is closed',
    sql: (s) => `select count(*) from ${s}.work_about where not coalesce((select g.enabled ${GATE}), false)`,
  },
  {
    label: 'about-here markers without two agreeing readers on the current hash',
    needs: ['loc_candidate', 'decisions'],
    sql: (s) => `with ${AGREED(s)}
      select count(*) from ${s}.work_about a
       where not exists (select 1 from agreed d where d.record_id = a.record_id and d.part = a.part and d.feature_id = a.feature_id and d.labels >= 2)`,
  },
  {
    // (no typed pin of another work, no LGED survey and no copy of it, whatever the gate's lists say)
    label: 'about-here markers from an excluded list',
    needs: ['gz'],
    sql: (s) => `select count(*) from ${s}.work_about a left join gz.feature f using (feature_id)
       where a.list not in ('nsdi', 'osm', 'dghs_loc')
          or not coalesce((select g.threshold -> 'lists' ? a.list ${GATE}), false)
          or split_part(a.feature_id, ':', 1) <> a.list or f.source_id <> a.list
          or concat_ws(' ', f.ext_ids ->> 'source', f.ext_ids ->> 'source_name') ~* 'lged'`,
  },
  {
    label: 'about-here markers on works drawn exactly',
    sql: (s) => `select count(*) from ${s}.work_about a
       where exists (select 1 from ${s}.work_place wp where wp.work_id = a.work_id and wp.precision <= 2)`,
  },
  {
    // (the build reads the work's places; this reads its records', so a gap between the two shows)
    label: 'about-here markers of works with a pin or line on any of their records',
    sql: (s) => `select count(*) from ${s}.work_about a
       where exists (select 1 from ${s}.record r join ${s}.record_place rp using (record_id)
                      where r.work_id = a.work_id and rp.precision <= 2)`,
  },
  {
    label: 'about-here markers on purchases, or on no work',
    sql: (s) => `select count(*) from ${s}.work_about a left join ${s}.work w using (work_id)
       where w.work_id is null or w.site_kind = 'purchase'`,
  },
  {
    // (as "pins within 30 m of a place centre": driven by the centres, through the index on geom)
    label: 'about-here markers within 30 m of a place centre',
    sql: (s) => `with c as materialized (
        select st_centroid(geom) as c from ${s}.place
         where geom is not null and status = 'current' and tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district')
        union all
        select centre from ${s}.place
         where centre is not null and status = 'current' and tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district'))
      select count(distinct (a.work_id, a.part)) from c join ${s}.work_about a on st_dwithin(a.geom, c.c, 0.0003)`,
  },
  {
    label: 'about-here markers without their list, licence, feature or facts, or not a point',
    sql: (s) => `select count(*) from ${s}.work_about
       where list is null or licence is null or feature_id is null or how is null or how -> 'feature' ->> 'kind' is null
          or geom is null or geometrytype(geom) <> 'POINT'`,
  },
  {
    label: "about-here markers not at their feature's own point",
    needs: ['gz'],
    sql: (s) => `select count(*) from ${s}.work_about a join gz.feature f using (feature_id) where st_equals(a.geom, f.pt) is not true`,
  },
  {
    // (an outline only is no point of the list's own: spec section 5)
    label: 'about-here markers whose feature is gone, flagged, not a site or only an outline',
    needs: ['gz'],
    sql: (s) => `select count(*) from ${s}.work_about a left join gz.feature f using (feature_id)
       where f.feature_id is null or f.site_ok is not true or f.admin_conflict or coalesce(cardinality(f.flags), 0) > 0
          or geometrytype(f.geom) is distinct from 'POINT'`,
  },
  {
    label: 'about-here markers where the landmark rule holds',
    needs: ['gz'],
    sql: (s) => `select count(*) from ${s}.work_about a join gz.feature f using (feature_id) join ${s}.record r using (record_id)
       where etl.loc_landmark_only(f.kind, concat_ws(' ', r.title_en, r.title_bn))`,
  },
  {
    // (the place the marker is counted in must be one of the work's own, and hold it: a union give or
    // take 2 km, an upazila exactly)
    label: "about-here markers more than about 2 km outside the work's place",
    sql: (s) => `select count(*) from ${s}.work_about a left join ${s}.place p using (place_id)
       where not exists (select 1 from ${s}.work_place wp where wp.work_id = a.work_id and wp.place_id = a.place_id and wp.precision in (3, 4))
          or p.place_id is null
          or (p.geom is not null and case when st_intersects(p.geom, a.geom) then false
                                          when p.tier in ('union', 'pourashava') then not st_dwithin(p.geom::geography, a.geom::geography, 2000)
                                          else true end)`,
  },
  {
    // Counted over every agreed pick, also one that got no marker: it shows that the name is not
    // unique. A record's best place is its finest union or upazila, else that of its pin or line.
    label: 'about-here features marking works whose places differ',
    needs: ['loc_candidate', 'decisions'],
    sql: (s) => `with ${AGREED(s)},
      places as (
        select d.feature_id, 'r' as via, (select rp.place_id from ${s}.record_place rp
                                 where rp.record_id = d.record_id and rp.precision between 1 and 4
                                 order by rp.precision <= 2, rp.precision, rp.place_id limit 1) as place_id
          from agreed d where d.feature_id in (select feature_id from ${s}.work_about)
        union all
        select feature_id, 'w', place_id from ${s}.work_about)
      select count(distinct feature_id) from (select feature_id from places group by feature_id, via having count(distinct place_id) > 1) x`,
  },
  {
    label: 'about-here works with only some of their parts',
    sql: (s) => `select count(*) from (select work_id from ${s}.work_about group by work_id
                       having count(*) <> max(n_parts) or min(n_parts) <> max(n_parts) or count(distinct feature_id) <> count(*)) x`,
  },
  {
    // (a number with four or more decimals looks like a coordinate)
    label: '"about here" facts holding coordinates or a feature id',
    sql: (s) => String.raw`select count(*) from ${s}.work_about where how::text ~ '\d{2}\.\d{4,}' or how -> 'feature' -> 'id' is not null or strpos(how::text, feature_id) > 0`,
  },
];

/** Runs every check on schema `s`. A `pub` built before step 65 existed has no work_about: that is no failure. */
export async function aboutChecks(query: Query, s: string, add: Add): Promise<void> {
  const num = async (q: string) => Number(Object.values((await query(q))[0])[0]);
  const [has] = await query(`select to_regclass('${s}.work_about') is not null as about, to_regclass('bld.about_would') is not null as would,
      to_regclass('gz.feature') is not null as gz, to_regclass('${s}.loc_candidate') is not null as loc_candidate,
      to_regprocedure('etl.loc_decisions(regclass)') is not null as decisions`);
  if (!has.about) {
    add('about-here markers (work_about)', s === 'pub' ? 'not built yet' : 'missing', '-', s === 'pub');
    return;
  }
  for (const c of ABOUT_CHECKS) {
    const missing = (c.needs ?? []).filter((n) => !has[n]);
    const bad = await num(missing.length ? `select count(*) from ${s}.work_about` : c.sql(s));
    add(c.label, bad, 0, bad === 0, missing.length && bad ? `cannot be read: no ${missing.join(', ')}` : undefined);
  }
  const selfTest = await num(String.raw`select ('{"x":"23.837936"}' ~ '\d{2}\.\d{4,}')::int + ('{"parts":2450}' ~ '\d{2}\.\d{4,}')::int`);
  if (selfTest !== 1) add('self-test: coordinate pattern in "about here" facts', selfTest, 1, false, 'the check cannot work: fix its pattern');
  // Printed, never a failure. (bld is the last build's, whichever schema is checked.)
  const byList = async (t: string) =>
    (await query(`select list, count(*) as n from ${t} group by 1 order by 1`)).map((r) => `${r.list} ${r.n}`).join(', ') || '0';
  add('about-here markers by list', await byList(`${s}.work_about`), '-', true);
  if (has.would) add('about-here markers the rules allow, by list (whatever the gate says)', await byList('bld.about_would'), '-', true);
}
