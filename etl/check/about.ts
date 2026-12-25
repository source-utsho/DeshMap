// The nightly checks of the "about here" markers (docs/specs/about-here/SPEC.md section 5, PLAN.md "The
// nightly checks"), run by reconcile.ts and, each against a planted bad row, by
// src/lib/loc/about.int.test.ts. They read the published rows again from the records, the readers'
// answers and the gazetteer, not through etl.about_rows or the build's bld tables, so that a mistake
// there shows here.
//
// What blocks (the lead's ruling of 25 Dec 2026): a bad row of work_about stops the swap like any other
// check. While the gate is closed work_about is empty and proves nothing, so on a new build (pub_next) the
// rules are also run on bld.about_would, the rows step 65 makes whatever the gate says; nobody sees
// those rows, so a bad one is only printed, one line per check, and counted apart (./summary.ts).

type Row = Record<string, unknown>;
type Query = (sql: string) => Promise<Row[]>;
type Notice = (line: string) => void;
type Add = (name: string, deshmap: number | string, expected: number | string, ok: boolean, note?: string) => void;

/** `sql` gives the work_id of each bad row among the markers `t`, read against schema `s` (of each bad feature,
 *  one of its works). `needs`: without these it cannot be read, and every marker is bad. */
export type AboutCheck = { label: string; sql: (s: string, t: string) => string; needs?: string[] };

const GATE = `from app.loc_gate g where g.method = 'agent_site_about'`;
// What two readers agreed on, on the current hash of each item. (Materialized: the planner takes the
// function for 1,000 rows and would run it again for each marker.)
const AGREED = (s: string) => `agreed as materialized (
      select d.record_id, d.part, d.feature_id, d.labels from etl.loc_decisions('${s}.loc_candidate') d
       where d.task = 'site' and d.status = 'accepted' and d.feature_id is not null)`;

export const ABOUT_GATE_CHECK = 'about-here markers while the about-here gate is closed';
/** Gate open: a row in one of the two tables and not in the other (one empty or half written would else pass). */
export const ABOUT_SAME_CHECK = 'about-here markers published but not allowed by the rules, or allowed and not published';
const SAME = (a: string, b: string) => `select work_id from ((table ${a} except table ${b}) union all (table ${b} except table ${a})) x`;
export const ABOUT_DRAWN_CHECK = 'about-here markers on works drawn exactly';
// Rule 6 on the record's own best place `p`, as step 37 has it: in a union or within 2 km of its outline,
// in an upazila. (On the work's place there is no allowance: the marker lies inside the outline.)
const FAR_OUTSIDE = (p: string) => `(${p}.geom is not null and case when st_intersects(${p}.geom, a.geom) then false
                                          when ${p}.tier in ('union', 'pourashava') then not st_dwithin(${p}.geom::geography, a.geom::geography, 2000)
                                          else true end)`;

export const ABOUT_CHECKS: AboutCheck[] = [
  {
    label: ABOUT_GATE_CHECK,
    sql: (_s, t) => `select work_id from ${t} where not coalesce((select g.enabled ${GATE}), false)`,
  },
  {
    label: 'about-here markers without two agreeing readers on the current hash',
    needs: ['loc_candidate', 'decisions'],
    sql: (s, t) => `with ${AGREED(s)}
      select a.work_id from ${t} a
       where not exists (select 1 from agreed d where d.record_id = a.record_id and d.part = a.part and d.feature_id = a.feature_id and d.labels >= 2)`,
  },
  {
    // (no typed pin of another work, no LGED survey and no copy of it, whatever the gate's lists say)
    label: 'about-here markers from an excluded list',
    needs: ['gz'],
    sql: (s, t) => `select a.work_id from ${t} a left join gz.feature f using (feature_id)
       where a.list not in ('nsdi', 'osm', 'dghs_loc')
          or not coalesce((select g.threshold -> 'lists' ? a.list ${GATE}), false)
          or split_part(a.feature_id, ':', 1) <> a.list or f.source_id <> a.list
          or concat_ws(' ', f.ext_ids ->> 'source', f.ext_ids ->> 'source_name') ~* 'lged'`,
  },
  {
    label: ABOUT_DRAWN_CHECK,
    sql: (s, t) => `select a.work_id from ${t} a
       where exists (select 1 from ${s}.work_place wp where wp.work_id = a.work_id and wp.precision <= 2)`,
  },
  {
    // (the build reads the work's places; this reads its records', so a gap between the two shows)
    label: 'about-here markers of works with a pin or line on any of their records',
    sql: (s, t) => `select a.work_id from ${t} a
       where exists (select 1 from ${s}.record r join ${s}.record_place rp using (record_id)
                      where r.work_id = a.work_id and rp.precision <= 2)`,
  },
  {
    label: 'about-here markers on purchases, or on no work',
    sql: (s, t) => `select a.work_id from ${t} a left join ${s}.work w using (work_id)
       where w.work_id is null or w.site_kind = 'purchase'`,
  },
  {
    // (the centres and distance of "pins within 30 m of a place centre", joined by cells of 0.001 degree:
    // bld.about_would has no index on geom, and without one every centre would meet every marker)
    label: 'about-here markers within 30 m of a place centre',
    sql: (s, t) => `with c as (
        select st_centroid(geom) as c from ${s}.place
         where geom is not null and status = 'current' and tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district')
        union all
        select centre from ${s}.place
         where centre is not null and status = 'current' and tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district')),
      cell as materialized (
        select c.c, x, y from c, generate_series(floor((st_x(c.c) - 0.0004) * 1000)::int, floor((st_x(c.c) + 0.0004) * 1000)::int) x,
                                 generate_series(floor((st_y(c.c) - 0.0004) * 1000)::int, floor((st_y(c.c) + 0.0004) * 1000)::int) y)
      select distinct a.work_id, a.part from ${t} a
        join cell on cell.x = floor(st_x(a.geom) * 1000)::int and cell.y = floor(st_y(a.geom) * 1000)::int
       where st_dwithin(a.geom, cell.c, 0.0003)`,
  },
  {
    label: 'about-here markers without their list, licence, feature or facts, or not a point',
    sql: (s, t) => `select work_id from ${t}
       where list is null or licence is null or feature_id is null or how is null or how -> 'feature' ->> 'kind' is null
          or geom is null or geometrytype(geom) <> 'POINT'`,
  },
  {
    label: "about-here markers not at their feature's own point",
    needs: ['gz'],
    sql: (s, t) => `select a.work_id from ${t} a join gz.feature f using (feature_id) where st_equals(a.geom, f.pt) is not true`,
  },
  {
    // (an outline only is no point of the list's own: spec section 5)
    label: 'about-here markers whose feature is gone, flagged, not a site or only an outline',
    needs: ['gz'],
    sql: (s, t) => `select a.work_id from ${t} a left join gz.feature f using (feature_id)
       where f.feature_id is null or f.site_ok is not true or f.admin_conflict or coalesce(cardinality(f.flags), 0) > 0
          or geometrytype(f.geom) is distinct from 'POINT'`,
  },
  {
    label: 'about-here markers where the landmark rule holds',
    needs: ['gz'],
    sql: (s, t) => `select a.work_id from ${t} a join gz.feature f using (feature_id) join ${s}.record r using (record_id)
       where etl.loc_landmark_only(f.kind, concat_ws(' ', r.title_en, r.title_bn))`,
  },
  {
    // Rule 11 (card AH2c): on the item the marker was read from, as the readers saw it (a marker with no item
    // fails the check of the two readers)
    label: "about-here markers where a look-alike fits the work's words better than the institution",
    needs: ['loc_candidate', 'alike_rule'],
    sql: (s, t) => `select a.work_id from ${t} a
       join ${s}.loc_candidate c on c.record_id = a.record_id and c.task = 'site' and c.part = a.part
       where etl.about_alike_fits_better(c.payload, a.feature_id)`,
  },
  {
    // Rule 12 (card AH2c): the item's location words name a district, none of them the marker's own, and not
    // as the name of one of the work's own unions or upazilas; the names again from the schema's place_alias.
    // With no district names the rule cannot be judged, so every marker counts (card AH2d).
    label: "about-here markers whose location words name another district",
    needs: ['loc_candidate', 'district_rule'],
    sql: (s, t) => `with dname as materialized (
        select array_agg(name) as names, jsonb_object_agg(name, district_id) as districts
          from (select a.alias_norm as name, min(a.place_id) as district_id from ${s}.place_alias a
                 where a.tier = 'district' and length(a.alias_norm) >= 4
                 group by a.alias_norm having count(distinct a.place_id) = 1) d)
      select a.work_id from ${t} a
        join ${s}.loc_candidate c on c.record_id = a.record_id and c.task = 'site' and c.part = a.part
        cross join dname
       where dname.names is null or etl.about_district_elsewhere(
               etl.about_names_found((select string_agg(x, ' ') from jsonb_array_elements_text(c.payload -> 'work' -> 'location_words') x),
                                     coalesce(dname.names, '{}')),
               dname.districts, a.district_id,
               (select array_agg(distinct pa.alias_norm) from ${s}.work_place wp
                  join ${s}.place_alias pa on pa.place_id in (wp.union_id, wp.upazila_id)
                 where wp.work_id = a.work_id and wp.precision between 3 and 4))`,
  },
  {
    label: "about-here markers whose record is not one of the work's",
    sql: (s, t) => `select a.work_id from ${t} a
       where not exists (select 1 from ${s}.record r where r.record_id = a.record_id and r.work_id = a.work_id)`,
  },
  {
    // Rule 10, over all records of the work: an item that names another number of institutions, or
    // another feature agreed for the same part.
    label: 'about-here markers the readings of the work contradict',
    needs: ['loc_candidate', 'decisions'],
    sql: (s, t) => `with ${AGREED(s)},
      sibling as materialized (select r.work_id, d.part, d.feature_id from agreed d join ${s}.record r using (record_id))
      select a.work_id from ${t} a join ${s}.record r on r.work_id = a.work_id
        join ${s}.loc_candidate c on c.record_id = r.record_id and c.task = 'site' where c.n_parts <> a.n_parts
      union
      select a.work_id from sibling b join ${t} a on a.work_id = b.work_id and a.part = b.part where a.feature_id <> b.feature_id`,
  },
  {
    // Rule 6: the place the marker is counted in is one of the work's finest (its unions, else its
    // upazilas), and its outline holds the point. A place with no outline holds none.
    label: "about-here markers outside the work's finest place, or far outside their record's",
    sql: (s, t) => `select a.work_id from ${t} a left join ${s}.place p using (place_id)
         left join lateral (select rp.place_id from ${s}.record_place rp where rp.record_id = a.record_id and rp.precision in (3, 4)
                             order by rp.precision, rp.place_id limit 1) best on true
         left join ${s}.place b on b.place_id = best.place_id
       where not exists (select 1 from ${s}.work_place wp
                          where wp.work_id = a.work_id and wp.place_id = a.place_id
                            and wp.precision = (select min(x.precision) from ${s}.work_place x where x.work_id = a.work_id and x.precision in (3, 4)))
          or st_intersects(p.geom, a.geom) is not true or b.place_id is null or ${FAR_OUTSIDE('b')}`,
  },
  {
    // Counted over every agreed pick, also one that got no marker: it shows that the name is not
    // unique. A record's best place is its finest union or upazila, else that of its pin or line.
    label: 'about-here features marking works whose places differ',
    needs: ['loc_candidate', 'decisions'],
    sql: (s, t) => `with ${AGREED(s)},
      places as (
        select d.feature_id, 'r' as via, null::bigint as work_id, (select rp.place_id from ${s}.record_place rp
                                 where rp.record_id = d.record_id and rp.precision between 1 and 4
                                 order by rp.precision <= 2, rp.precision, rp.place_id limit 1) as place_id
          from agreed d
        union all
        select feature_id, 'w', work_id, place_id from ${t})
      select min(work_id) as work_id from places group by feature_id
        having bool_or(via = 'w') and (count(distinct place_id) filter (where via = 'r') > 1 or count(distinct place_id) filter (where via = 'w') > 1)`,
  },
  {
    label: 'about-here works with only some of their parts',
    sql: (s, t) => `select work_id from ${t} group by work_id
                       having count(*) <> max(n_parts) or min(n_parts) <> max(n_parts) or count(distinct feature_id) <> count(*)`,
  },
  {
    label: "about-here markers whose licence or institution is not the list's",
    needs: ['gz'],
    sql: (_s, t) => `select a.work_id from ${t} a join gz.feature f using (feature_id) join gz.source src on src.source_id = f.source_id
       where a.licence <> src.licence or a.how -> 'feature' ->> 'name_en' is distinct from f.name_en
          or a.how -> 'feature' ->> 'name_bn' is distinct from f.name_bn or a.how -> 'feature' ->> 'source' is distinct from f.source_id`,
  },
  {
    // (a number with four or more decimals looks like a coordinate; the readers are a number, never their labels)
    label: '"about here" facts holding coordinates, a feature id, a reader or a key not theirs',
    sql: (_s, t) => String.raw`select work_id from ${t} where how::text ~ '\d{2}\.\d{4,}' or strpos(how::text, feature_id) > 0
          or how - array['method', 'part', 'parts', 'readers', 'prompt_version', 'feature'] <> '{}'
          or (how -> 'feature') - array['name_en', 'name_bn', 'kind', 'village', 'union', 'union_bn', 'upazila', 'upazila_bn', 'source', 'source_title'] <> '{}'
          or jsonb_typeof(how -> 'readers') is distinct from 'number'`,
  },
];

/** The start of a printed line that blocks nothing: the operator looks for it before a read sample is drawn. */
export const ABOUT_CLOSED_PREFIX = 'ABOUT-HERE (gate closed, not blocking):';
/** The same, for a check of the live pub (`pnpm test:data`), where the gate may be open. */
export const ABOUT_LIVE_PREFIX = 'ABOUT-HERE (live pub, not blocking):';

/** Runs every check on schema `s`: `add` for one that blocks, `notice` for a line that is only printed. A
 *  `pub` built before step 65 existed has no work_about: that is no failure. */
export async function aboutChecks(query: Query, s: string, add: Add, notice: Notice): Promise<void> {
  const [has] = await query(`select to_regclass('${s}.work_about') is not null as about, to_regclass('bld.about_would') is not null as would,
      to_regclass('gz.feature') is not null as gz, to_regclass('${s}.loc_candidate') is not null as loc_candidate,
      to_regprocedure('etl.loc_decisions(regclass)') is not null as decisions,
      to_regprocedure('etl.about_alike_fits_better(jsonb, text)') is not null as alike_rule,
      to_regprocedure('etl.about_district_elsewhere(text[], jsonb, text, text[])') is not null as district_rule,
      coalesce((select g.enabled ${GATE}), false) as open`);
  if (!has.about) {
    add('about-here markers (work_about)', s === 'pub' ? 'not built yet' : 'missing', '-', s === 'pub');
    return;
  }
  const badIn = async (c: AboutCheck, t: string) => {
    const missing = (c.needs ?? []).filter((n) => !has[n]);
    const [r] = await query(`with bad as materialized (${missing.length ? `select work_id from ${t}` : c.sql(s, t)})
      select (select count(*) from bad) as n,
             (select string_agg(w::text, ', ' order by w) from (select distinct work_id as w from bad order by 1 limit 5) x) as works`);
    const bad = Number(r.n);
    return { bad, note: bad ? `${missing.length ? `cannot be read: no ${missing.join(', ')}; ` : ''}work ids (up to 5): ${r.works}` : undefined };
  };
  for (const c of ABOUT_CHECKS) {
    const { bad, note } = await badIn(c, `${s}.work_about`);
    // On a new build a marker beside a pin is a fault of the build. The live pub may have changed since
    // its build, and the tile and the page leave such a marker out as they read it.
    if (bad && s === 'pub' && c.label === ABOUT_DRAWN_CHECK) notice(`${ABOUT_LIVE_PREFIX} ${c.label}: ${bad}; the site does not show them; ${note}`);
    else add(c.label, bad, 0, bad === 0, note);
  }
  // (a check of the live pub leaves bld alone: it may be of another build)
  if (s !== 'pub') {
    // step 65 makes the table before work_about, so without it the build is broken: that blocks
    add('bld.about_would made by step 65', has.would ? 'yes' : 'missing', '-', Boolean(has.would));
    if (has.would && has.open) {
      // the same rows, so the rules are not run on them twice
      const { bad, note } = await badIn({ label: ABOUT_SAME_CHECK, sql: () => SAME(`${s}.work_about`, 'bld.about_would') }, '');
      add(ABOUT_SAME_CHECK, bad, 0, bad === 0, note);
    } else if (has.would)
      for (const c of ABOUT_CHECKS.filter((x) => x.label !== ABOUT_GATE_CHECK)) {
        const { bad, note } = await badIn(c, 'bld.about_would');
        if (bad) notice(`${ABOUT_CLOSED_PREFIX} ${c.label}: ${bad}; ${note}`);
      }
  }
  const selfTest = Number((await query(String.raw`select ('{"x":"23.837936"}' ~ '\d{2}\.\d{4,}')::int + ('{"parts":2450}' ~ '\d{2}\.\d{4,}')::int as n`))[0].n);
  if (selfTest !== 1) add('self-test: coordinate pattern in "about here" facts', selfTest, 1, false, 'the check cannot work: fix its pattern');
  // Printed, never a failure. (bld is the last build's, whichever schema is checked.)
  const byList = async (t: string) =>
    (await query(`select list, count(*) as n from ${t} group by 1 order by 1`)).map((r) => `${r.list} ${r.n}`).join(', ') || '0';
  add('about-here markers by list', await byList(`${s}.work_about`), '-', true);
  if (has.would) add('about-here markers the rules allow, by list (whatever the gate says)', await byList('bld.about_would'), '-', true);
}
