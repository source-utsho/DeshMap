-- Step 37 (after 37_loc_agent.sql, before 38): method 6, RHD roads on RHD's own map (docs/LOCATE.md
-- "Method 6 — RHD roads", card K7). Reads src.rhd_work_package (RHD's map of works, layer PMP_All)
-- and src.rhd_road_line (RHD's field road layer, km chainage on every segment), both copied from
-- the warehouse, licence rhd-gis (never in the open files or the API: src/lib/loc/licence.ts).
-- Writes bld.rhd_* (everything read and decided: the yields and the hand reads come from there)
-- and, only while each method's own gate is on, P2 lines to bld.record_place.
--   which records  an RHD office's, not an R1 kind (awards, orders and projects are never drawn),
--                  not a purchase; a record whose work has a pin or a line already is only counted
--   6a package     the record's package number (etl.rhd_package_key) is a package RHD draws: the
--                  line is that drawing, every part of it. Refused: a part with no drawing, parts in
--                  two divisions, title road numbers other than the package's, package chainage
--                  more than 1 km outside the km the title gives (or km in the title it cannot read),
--                  title km far longer than the package, a drawing not about its chainage length
--                  (gate rhd_package, migration 308: a hand read of 97%)
--   6b km          the title gives exactly one RHD road number (etl.rhd_road_nos) and km figures
--                  (etl.rhd_km_ranges, never 'unclear'); each range, widened by etl.rhd_band_m at
--                  each end, is cut out of that road's segments by their chainage. A segment cut
--                  part way must be one line whose direction its neighbours tell (the end nearer the
--                  segment before it is its start) and whose drawn length is within 15% of its
--                  chainage; a segment wholly inside the range is taken whole. Refused: a km beyond
--                  the road's ends, a gap of over 100 m in the road's segments, over 20 km in all
--                  with the band, a segment drawn under half its chainage, a range of a list that
--                  gives no line (gate rhd_stretch, migration 300: landmark calibration, bld.rhd_landmark)
--   both           the line lies within 5 km of the buying division's district and within 2 km of a
--                  union or upazila the record names (5 km of a district, when it names only that);
--                  a work gets one RHD line: its records must agree, and a package beats a km stretch
-- Variables (for a private run): b (bld), pn (pub_next), sx (src), gzs (gz).

\set ON_ERROR_STOP on
\if :{?b}
\else
\set b bld
\endif
\if :{?pn}
\else
\set pn pub_next
\endif
\if :{?sx}
\else
\set sx src
\endif
\if :{?gzs}
\else
\set gzs gz
\endif

drop table if exists :b.rhd_rec, :b.rhd_place, :b.rhd_seg, :b.rhd_pkg, :b.rhd_pkg_judged, :b.rhd_range, :b.rhd_piece,
  :b.rhd_km_judged, :b.rhd_landmark;
delete from :b.record_place where method in ('rhd_package', 'rhd_stretch');
\timing on

select to_regclass(:'sx' || '.rhd_road_line') is not null and to_regclass(:'sx' || '.rhd_work_package') is not null as have_rhd \gset
\if :have_rhd
\else
\echo step 37: the RHD tables are not copied yet (etl/refresh.sh); method 6 is skipped
\endif

\if :have_rhd
-- the records: RHD's, not R1, with a package number RHD draws or a km figure in the title
create table :b.rhd_rec as
with r as (
  select r.record_id, r.work_id, r.procurement_nature as nature, coalesce(r.title_en, r.title_bn) as title,
         etl.rhd_package_key(r.package_no) as pkey, r.package_no
    from :pn.record r
   where r.organization ~* 'roads\s*(&|and)\s*highways'
     and not (etl.kind_family(r.kind) in ('award', 'order') or r.kind in ('adp_project', 'aid_project', 'agency_project'))
)
select r.*, etl.rhd_road_nos(r.title) as roads,
       (select jsonb_agg(to_jsonb(k) order by k.seq) from etl.rhd_km_ranges(r.title) k) as km
  from r
 where r.pkey in (select package_key from :sx.rhd_work_package)
    or r.title ~* '(\mk\.?\s?m|\mch\M|chainage|\d(st|nd|rd|th)\s*(\(?p(art)?\)?\s*)?k\.?m)';
delete from :b.rhd_rec where km is null and (pkey is null or pkey not in (select package_key from :sx.rhd_work_package));
-- (the index before the update: built after it, it is marked indcheckxmin and no query may use it
-- while any older transaction is open, e.g. a gazetteer build; the gap check then scans rhd_rec once
-- a range and step 37 runs over ten minutes instead of seconds; K7b dry run)
create index on :b.rhd_rec (record_id);
alter table :b.rhd_rec add column purchase bool, add column drawn bool, add column office_district_id text;
update :b.rhd_rec m set purchase = etl.is_purchase(m.nature, etl.work_type(m.title, m.nature), m.title),
       office_district_id = (select max(rp.office_district_id) from :b.record_place rp where rp.record_id = m.record_id),
       -- a work is one place on the map: one already drawn (any of its records) is left as it is
       drawn = exists (select 1 from :b.record_place rp join :pn.record o using (record_id)
                        where o.work_id = m.work_id and rp.precision <= 2);
analyze :b.rhd_rec;

-- the unions, upazilas and districts the record's text names (not the office's territory)
create table :b.rhd_place as
select rp.record_id, min(rp.precision) as precision, st_collect(p.geom) filter (where rp.precision <= 4) as fine,
       st_collect(p.geom) filter (where rp.precision = 5) as coarse
  from :b.record_place rp join :pn.place p using (place_id)
 where rp.record_id in (select record_id from :b.rhd_rec) and rp.precision between 3 and 5 and p.geom is not null
   and rp.evidence not in ('office_territory_district', 'office_territory')
 group by 1;
create index on :b.rhd_place (record_id);

-- 6a: the packages
create table :b.rhd_pkg as
select package_key, min(package_no) as package_no, count(*) as n_parts, count(geom) as n_drawn,
       coalesce(array_agg(distinct road_no order by road_no) filter (where road_no is not null), '{}') as roads,
       coalesce(array_agg(distinct division order by division) filter (where division is not null), '{}') as divisions,
       round(min(least(start_chainage_km, end_chainage_km)) * 1000)::int as lo_m,
       round(max(greatest(start_chainage_km, end_chainage_km)) * 1000)::int as hi_m,
       -- (the parts' own chainage lengths, summed: a package of several roads has no one span)
       round(sum(abs(end_chainage_km - start_chainage_km)) * 1000)::int as chain_len_m,
       round(sum(st_length(geom::geography)))::int as drawn_m,
       st_multi(st_union(geom)) as geom
  from :sx.rhd_work_package group by 1;
create index on :b.rhd_pkg (package_key);

create table :b.rhd_pkg_judged as
select m.record_id, m.work_id, m.title, m.package_no, k.package_key, k.n_parts, k.n_drawn, k.roads, k.divisions, m.roads as title_roads,
       m.office_district_id, k.geom,
       case when m.drawn then 'record_has_pin_or_line'
            when m.purchase then 'purchase'
            when k.n_drawn = 0 then 'rhd_package_not_drawn'
            when k.n_drawn < k.n_parts then 'rhd_package_partly_drawn'
            when cardinality(k.divisions) > 1 then 'rhd_package_several_divisions'
            -- the title and the package name the same roads, and the package's chainage lies within
            -- the km the title gives (1 km either side): RHD's map of works has whole roads drawn
            -- for a work on a few km of them, and roads a title never names
            when cardinality(m.roads) > 0 and not (m.roads @> k.roads and k.roads @> m.roads) then 'rhd_package_road_differs'
            when t.lo is not null and (k.lo_m < t.lo - 1000 or k.hi_m > t.hi + 1000) then 'rhd_package_km_differs'
            when m.km @> '[{"form": "unclear"}]' then 'rhd_package_km_differs'
            -- (card K7b) the title's km must also be about as long as the package, so a garbled or
            -- whole-road figure ("km 0-999") cannot stand for any package on the road: the km the
            -- title states, in all, at most 1.5 times the package's chainage plus 2 km; and a
            -- title with km and a package with no chainage cannot be compared
            when t.lo is not null and k.lo_m is null then 'rhd_package_km_differs'
            when t.lo is not null and t.len > 1.5 * k.chain_len_m + 2000 then 'rhd_package_km_differs'
            -- RHD's drawing must be about as long as RHD's own chainage of the package (half to
            -- twice): a part drawn over the whole road, or a stub, is no drawing of the work
            when k.chain_len_m > 0 and (k.drawn_m < 0.5 * k.chain_len_m or k.drawn_m > 2 * k.chain_len_m + 1000)
              then 'rhd_package_length_differs'
            when d.geom is not null and not etl.rhd_near(k.geom, d.geom, 5000) then 'rhd_package_outside_division'
            when pl.fine is not null and not etl.rhd_near(k.geom, pl.fine, 2000) then 'rhd_outside_place'
            when pl.fine is null and pl.coarse is not null and not etl.rhd_near(k.geom, pl.coarse, 5000) then 'rhd_outside_place'
            else 'rhd_package' end as status
  from :b.rhd_rec m
  join :b.rhd_pkg k on k.package_key = m.pkey
  left join :pn.place d on d.place_id = m.office_district_id and d.tier = 'district'
  left join :b.rhd_place pl on pl.record_id = m.record_id
  left join lateral (select min((x ->> 'from_m')::int) as lo, max((x ->> 'to_m')::int) as hi,
                            sum((x ->> 'to_m')::int - (x ->> 'from_m')::int) as len
                       from jsonb_array_elements(m.km) x where x ->> 'form' <> 'unclear') t on true;
create index on :b.rhd_pkg_judged (record_id);

-- 6b: the road's segments, in metres of chainage, with their direction
create table :b.rhd_seg as
with s as (
  select road_no, objectid, road_name, round(start_chainage_km * 1000)::int as a_m, round(end_chainage_km * 1000)::int as b_m,
         geom, case when geometrytype(geom) = 'LINESTRING' then geom
                    when geometrytype(st_linemerge(geom)) = 'LINESTRING' then st_linemerge(geom) end as line
    from :sx.rhd_road_line
   where geom is not null and start_chainage_km is not null and end_chainage_km > start_chainage_km
), nb as (
  select s.*, lag(geom) over w as prev_g, lead(geom) over w as next_g
    from s window w as (partition by road_no order by a_m, b_m, objectid)
), d as (
  select nb.*,
         coalesce(st_distance(st_startpoint(line)::geography, prev_g::geography), 0)
           + coalesce(st_distance(st_endpoint(line)::geography, next_g::geography), 0) as fwd,
         coalesce(st_distance(st_endpoint(line)::geography, prev_g::geography), 0)
           + coalesce(st_distance(st_startpoint(line)::geography, next_g::geography), 0) as rev,
         (prev_g is not null)::int + (next_g is not null)::int as n_nb
    from nb
)
select road_no, objectid, road_name, a_m, b_m, geom,
       round(st_length(geom::geography))::int as drawn_m,
       -- the direction: known only when a neighbour touches the end it says (500 m) and the other
       -- way round is clearly worse (50 m); a lone segment's direction is not known
       case when line is null or n_nb = 0 or abs(fwd - rev) < 50 or least(fwd, rev) > 500 * n_nb then null
            when fwd < rev then line else st_reverse(line) end as oline
  from d;
create index on :b.rhd_seg (road_no, a_m);

-- each km range, as stated ('core') and widened by the band ('band'), clamped to the road's ends
create table :b.rhd_range as
select m.record_id, k.seq, v.variant, k.from_m, k.to_m, x.lo_road, x.hi_road, x.band_m,
       case v.variant when 'band' then greatest(k.from_m - x.band_m, x.lo_road) else k.from_m end as lo,
       case v.variant when 'band' then least(k.to_m + x.band_m, x.hi_road) else k.to_m end as hi
  from :b.rhd_rec m
  cross join lateral jsonb_to_recordset(m.km) k(seq int, from_m int, to_m int, form text)
  cross join lateral (select min(s.a_m) as lo_road, max(s.b_m) as hi_road, etl.rhd_band_m(k.to_m / 1000.0) as band_m
                        from :b.rhd_seg s where s.road_no = m.roads[1]) x
  cross join (values ('core'), ('band')) v(variant)
 where cardinality(m.roads) = 1 and k.form <> 'unclear' and not m.drawn and not m.purchase;

create table :b.rhd_piece as
select g.record_id, g.seq, g.variant, s.objectid,
       (g.lo <= s.a_m and g.hi >= s.b_m) as whole,
       -- (card K7b) a segment drawn under half its chainage length is a sketch, not the road: 62 of
       -- 3,507 segments, one of them km 0-9 drawn 1.3 km long; a work on it is refused, whole or cut
       (s.drawn_m < 0.5 * (s.b_m - s.a_m)) as short,
       case when g.lo <= s.a_m and g.hi >= s.b_m then s.geom
            when s.oline is not null and abs(s.drawn_m - (s.b_m - s.a_m)) <= 0.15 * (s.b_m - s.a_m)
              then st_linesubstring(s.oline, greatest(0, (g.lo - s.a_m)::float8 / (s.b_m - s.a_m)),
                                             least(1, (g.hi - s.a_m)::float8 / (s.b_m - s.a_m))) end as geom
  from :b.rhd_range g
  join :b.rhd_rec m using (record_id)
  join :b.rhd_seg s on s.road_no = m.roads[1] and s.a_m <= g.hi and s.b_m >= g.lo
                   -- (a point on a segment's end is that segment's, not a zero-length piece of the next)
                   and not (g.lo = g.hi and s.b_m = g.lo and exists (select 1 from :b.rhd_seg n where n.road_no = s.road_no
                                                                       and n.a_m <= g.lo and n.b_m > g.lo));
create index on :b.rhd_piece (record_id);

create table :b.rhd_km_judged as
with gaps as (
  -- what the road's segments (each 50 m wider at both ends) leave uncovered of a stated range
  -- (a band clamped past a road's end runs backwards: that range is 'beyond', not a gap)
  select g.record_id, bool_or(g.lo <= g.hi and not isempty(
           int4multirange(int4range(g.lo, g.hi, '[]'))
           - coalesce((select range_agg(int4range(s.a_m - 50, s.b_m + 50, '[]')) from :b.rhd_seg s
                        join :b.rhd_rec m on m.record_id = g.record_id where s.road_no = m.roads[1]), '{}'::int4multirange))) as gap,
         bool_or(g.from_m > g.hi_road + 50 or g.to_m < g.lo_road - 50) as beyond,
         sum(g.hi - g.lo) filter (where g.variant = 'band') as band_len_m,
         max(g.band_m) as band_m
    from :b.rhd_range g where g.variant = 'core' or g.variant = 'band' group by 1
), lines as (
  select record_id,
         bool_or(geom is null) as unclear_piece,
         bool_or(short) as short_piece,
         -- every stated range of a list must give a piece of line (card K7b)
         count(distinct seq) filter (where variant = 'band') as n_ranges_drawn,
         st_multi(st_collectionextract(st_collect(geom) filter (where variant = 'band'), 2)) as geom,
         -- (a stated point is a point: no band)
         st_collect(geom) filter (where variant = 'core') as core
    from :b.rhd_piece group by 1
)
select m.record_id, m.work_id, m.title, m.roads, m.km, m.office_district_id,
       (select min(s.road_name) from :b.rhd_seg s where s.road_no = m.roads[1]) as road_name,
       gp.band_m, gp.band_len_m, l.geom, l.core,
       case when m.drawn then 'record_has_pin_or_line'
            when m.purchase then 'purchase'
            when m.km is null then 'rhd_no_km'
            when m.km @> '[{"form": "unclear"}]' then 'rhd_km_unclear'
            when cardinality(m.roads) = 0 then 'rhd_no_road_no'
            when cardinality(m.roads) > 1 then 'rhd_several_roads'
            when not exists (select 1 from :b.rhd_seg s where s.road_no = m.roads[1]) then 'rhd_road_not_in_layer'
            when gp.beyond then 'chainage_beyond_line'
            when gp.gap then 'rhd_km_gap'
            when gp.band_len_m > 20000 then 'rhd_km_too_long'
            when l.short_piece then 'rhd_segment_short'
            when l.record_id is null or l.unclear_piece or l.geom is null or st_isempty(l.geom)
              or l.n_ranges_drawn < jsonb_array_length(m.km) then 'rhd_segment_unclear'
            when d.geom is not null and not etl.rhd_near(l.geom, d.geom, 5000) then 'rhd_stretch_outside_division'
            when pl.fine is not null and not etl.rhd_near(l.geom, pl.fine, 2000) then 'rhd_outside_place'
            when pl.fine is null and pl.coarse is not null and not etl.rhd_near(l.geom, pl.coarse, 5000) then 'rhd_outside_place'
            else 'rhd_stretch' end as status
  from :b.rhd_rec m
  left join gaps gp using (record_id)
  left join lines l using (record_id)
  left join :pn.place d on d.place_id = m.office_district_id and d.tier = 'district'
  left join :b.rhd_place pl on pl.record_id = m.record_id
 where m.km is not null;
create index on :b.rhd_km_judged (record_id);

-- the place a line is listed under: the upazila (else the district) under the middle of its
-- longest piece
alter table :b.rhd_pkg_judged add column place_id text;
alter table :b.rhd_km_judged add column place_id text;
update :b.rhd_pkg_judged j set place_id = x.place_id
  from (select j2.record_id,
               (select p.place_id from :pn.place p
                 where p.tier in ('upazila', 'city_corporation', 'district') and p.status = 'current' and p.geom is not null
                   and st_intersects(p.geom, (select st_lineinterpolatepoint(d.geom, 0.5) from st_dump(j2.geom) d
                                               order by st_length(d.geom) desc limit 1))
                 order by p.tier = 'district', p.place_id limit 1) as place_id
          from :b.rhd_pkg_judged j2 where j2.status = 'rhd_package') x
 where x.record_id = j.record_id;
update :b.rhd_km_judged j set place_id = x.place_id
  from (select j2.record_id,
               (select p.place_id from :pn.place p
                 where p.tier in ('upazila', 'city_corporation', 'district') and p.status = 'current' and p.geom is not null
                   and st_intersects(p.geom, (select st_lineinterpolatepoint(d.geom, 0.5) from st_dump(j2.geom) d
                                               order by st_length(d.geom) desc limit 1))
                 order by p.tier = 'district', p.place_id limit 1) as place_id
          from :b.rhd_km_judged j2 where j2.status = 'rhd_stretch') x
 where x.record_id = j.record_id;
update :b.rhd_pkg_judged set status = 'rhd_outside_bangladesh' where status = 'rhd_package' and place_id is null;
update :b.rhd_km_judged set status = 'rhd_outside_bangladesh' where status = 'rhd_stretch' and place_id is null;

-- One work, one RHD line (card K7b). Each record was judged on its own, and the records of one
-- work can give different lines (a re-tender with a corrected title, another package number): a
-- work whose would-draw records of a method do not all give the same line is refused, whichever
-- record is right. Records that give the same line give the same row (same road, km and place).
-- Between the methods, a work 6a draws is not drawn by 6b (the inserts below).
alter table :b.rhd_km_judged add column line_key text;
update :b.rhd_km_judged j set line_key = j.roads[1] || ':' || (select string_agg(x.from_m || '-' || x.to_m, ',' order by x.from_m, x.to_m)
                                                               from jsonb_to_recordset(j.km) x(from_m int, to_m int))
 where j.status = 'rhd_stretch';
update :b.rhd_pkg_judged j set status = 'rhd_records_differ'
 where j.status = 'rhd_package'
   and exists (select 1 from :b.rhd_pkg_judged o where o.work_id = j.work_id and o.status = 'rhd_package' and o.package_key <> j.package_key);
update :b.rhd_km_judged j set status = 'rhd_records_differ'
 where j.status = 'rhd_stretch'
   and exists (select 1 from :b.rhd_km_judged o where o.work_id = j.work_id and o.status = 'rhd_stretch' and o.line_key <> j.line_key);

-- The gate's test for 6b (docs/LOCATE.md method 6 "Calibration"): a title that gives one km (a
-- point, or one km of road) and a landmark in brackets right after it ("at 58th km (Kalipur
-- Bazar)") is measured: the distance from the stated km (no band) to the nearest market, bus stop,
-- ghat or village of that name within 30 km.
create table :b.rhd_landmark as
with one as (
  select j.record_id, j.core, j.band_m, lower(j.title) as t
    from :b.rhd_km_judged j
   where j.status = 'rhd_stretch' and jsonb_array_length(j.km) = 1 and (j.km -> 0 ->> 'to_m')::int - (j.km -> 0 ->> 'from_m')::int <= 1000
), mark as (
  select o.record_id, o.core, o.band_m, m[1] as phrase,
         public.dm_norm(btrim(regexp_replace(m[1], '\m(bazar|bazaar|bajar|hat|haat|more|mor|moor|bus|stand|stoppage|stop|bridge|ghat'
                                                  || '|chowrasta|chourasta|chowrasta|square|gate|point|intersection|market|area|near|at)\M', ' ', 'g'))) as nm
    from one o
    cross join lateral regexp_matches(o.t, '(?:km\.?|\d\s*m|\d)\s*(?:\(\s*p\s*\)\s*)?\(\s*([a-z][a-z .''-]{2,40}?)\s*\)', 'g') m
)
select k.record_id, k.phrase, k.nm, k.band_m, f.feature_id, f.kind, f.name_en,
       round(st_distance(k.core::geography, f.pt::geography))::int as distance_m
  from mark k
  cross join lateral (select f.* from :gzs.feature f
                       where f.kind in ('market', 'bus_station', 'ghat', 'settlement', 'village') and f.core_norm = k.nm
                         and f.pt is not null and st_dwithin(f.pt, k.core, 0.3)
                       order by f.pt <-> k.core limit 1) f
 where length(k.nm) >= 4 and k.nm !~ '^(left|right|both|side|lhs|rhs|part)( |$)';

-- the rows, while each gate is on; a work both methods draw gets its package
insert into :b.record_place (record_id, precision, place_id, geom, road_code, evidence, confidence, source,
                             differs_from_office, office_district_id, method, feature_id, licence, role, how)
select j.record_id, 2, j.place_id, j.geom, case when cardinality(j.roads) = 1 then j.roads[1] end, 'rhd_package', 'medium', 'rhd_gis',
       up.district_id is distinct from j.office_district_id, j.office_district_id, 'rhd_package', 'rhd_pkg:' || j.package_key,
       'rhd-gis', 'site',
       jsonb_strip_nulls(jsonb_build_object('method', 'rhd_package', 'package_no', j.package_no, 'roads', to_jsonb(j.roads),
                                            'n_parts', j.n_parts, 'division', j.divisions[1]))
  from :b.rhd_pkg_judged j
  left join :b.place_up up on up.place_id = j.place_id
 where j.status = 'rhd_package'
   and coalesce((select enabled from app.loc_gate where method = 'rhd_package'), false);

insert into :b.record_place (record_id, precision, place_id, geom, road_code, evidence, confidence, source,
                             differs_from_office, office_district_id, method, licence, role, stretch_m, how)
select j.record_id, 2, j.place_id, j.geom, j.roads[1], 'road_stretch_rhd', 'medium', 'rhd_gis',
       up.district_id is distinct from j.office_district_id, j.office_district_id, 'rhd_stretch', 'rhd-gis', 'site',
       int4range((select min((k ->> 'from_m')::int) from jsonb_array_elements(j.km) k),
                 (select max((k ->> 'to_m')::int) from jsonb_array_elements(j.km) k), '[]'),
       jsonb_strip_nulls(jsonb_build_object('method', 'rhd_stretch', 'road_no', j.roads[1], 'road_name', j.road_name,
         'ranges', (select jsonb_agg(jsonb_build_object('from_km', round((k ->> 'from_m')::int / 1000.0, 3), 'to_km', round((k ->> 'to_m')::int / 1000.0, 3))
                                     order by (k ->> 'seq')::int)
                      from jsonb_array_elements(j.km) k),
         'band_m', j.band_m))
  from :b.rhd_km_judged j
  left join :b.place_up up on up.place_id = j.place_id
 where j.status = 'rhd_stretch'
   and not exists (select 1 from :b.record_place o join :pn.record r2 using (record_id)
                    where r2.work_id = j.work_id and o.method = 'rhd_package')
   and coalesce((select enabled from app.loc_gate where method = 'rhd_stretch'), false);
analyze :b.record_place;

\echo step 37 method 6, RHD roads (rows added only while each gate is on; would-draw: status rhd_package / rhd_stretch)
select '6a package' as method, status, count(*) as records, count(distinct work_id) as works from :b.rhd_pkg_judged group by 1, 2
union all
select '6b km', status, count(*), count(distinct work_id) from :b.rhd_km_judged group by 1, 2
order by 1, 3 desc;
-- (a work both would draw gets the package line only)
select count(distinct p.work_id) as works_both_methods
  from :b.rhd_pkg_judged p join :b.rhd_km_judged k using (work_id) where p.status = 'rhd_package' and k.status = 'rhd_stretch';
select count(*) as landmarks, percentile_cont(0.5) within group (order by distance_m) as median_m,
       round(avg((distance_m <= band_m)::int), 3) as within_band
  from :b.rhd_landmark;
select method, count(*) as rows_added from :b.record_place where method in ('rhd_package', 'rhd_stretch') group by 1;
\endif
