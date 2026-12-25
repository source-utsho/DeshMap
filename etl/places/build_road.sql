-- Builds <schema>.road__build: one line per LGED road code in src.lged_road_segments (about 70,000),
-- not only the ~25,600 codes some work_location record is placed on (road_in_map): a title that
-- cites a road the warehouse did not match can then be drawn on it (docs/LOCATE.md, method 1,
-- 36_locate.sql). run.sh swaps it in as <schema>.road. Needs <schema>.place__build.
--
-- Also the roads of the 2014 file's uncoded units (card RD1, docs/LOCATE.md "Roads of the uncoded
-- upazilas"): 88 (district, upazila) units, whole upazilas, carry no nine-digit road_code at all, only
-- the four-digit lgedcode (class + serial). Their roads get a line too, one per (unit, lgedcode),
-- under a key that is not an LGED ID and can never be taken for one ('lged2014:<unit>:<lgedcode>'),
-- with code_basis 'none'. Nothing public uses such a road until a gate says so (36_locate.sql,
-- 52_work_road.sql; the camera and open reports keep to nine-digit codes). <schema>.road_unit__build
-- holds every unit of the file with where its segments lie, the input of the derived code that
-- step 36 may give an uncoded unit's roads (code_derived; it confirms the prefix with the titles).

\set ON_ERROR_STOP on
set client_min_messages = warning;
set work_mem = '256MB';

-- Segments of every road. 18 segments in the source are a single point or otherwise broken; they
-- are left out, and a road made only of such segments gets no row. A segment of an uncoded unit
-- (no road_code) is keyed by its unit and lgedcode (every such segment has both).
create temp table t_seg as
select case when s.road_code ~ '^[0-9]{9}$' then s.road_code
            else 'lged2014:' || left(md5(s.district || '|' || s.upazila), 8) || ':' || lpad(s.lgedcode::text, 4, '0') end as road_code,
       s.road_code is null as uncoded, s.district, s.upazila,
       s.road_name, s.road_type, s.len_km, d.geom
from src.lged_road_segments s
cross join lateral (select (ST_Dump(s.geom)).geom) d
where (s.road_code ~ '^[0-9]{9}$'
       or (s.road_code is null and s.lgedcode between 0 and 9999 and s.district is not null and s.upazila is not null))
  and GeometryType(d.geom) = 'LINESTRING' and ST_NPoints(d.geom) >= 2 and ST_IsValid(d.geom) and ST_Length(d.geom) > 0;

create temp table t_road as
select road_code,
       ST_Multi(ST_LineMerge(ST_Collect(geom))) as geom,
       count(*)::int as n_segments
from t_seg group by road_code;

-- A road code can carry several names (segments surveyed at different times); the name on the
-- greatest length wins, the number of different names is kept so a caller can tell.
create temp table t_road_name as
select distinct on (road_code) road_code, road_name, n_names
from (
  select road_code, nullif(btrim(road_name), '') as road_name, sum(len_km) as km,
         count(*) filter (where nullif(btrim(road_name), '') is not null) over (partition by road_code) as n_names
  from t_seg group by road_code, nullif(btrim(road_name), '')
) q
order by road_code, (road_name is null), km desc, road_name;

create temp table t_road_type as
select distinct on (road_code) road_code, road_type
from (select road_code, road_type, sum(len_km) as km from t_seg where road_type is not null group by 1, 2) q
order by road_code, km desc, road_type;

-- Which upazila (or city corporation) the road runs in: the one holding the greatest length of it.
create temp table t_road_place as
select r.road_code, p.place_id, p.district_id,
       case when ST_CoveredBy(r.geom, p.geom) then ST_Length(r.geom) else ST_Length(ST_Intersection(r.geom, p.geom)) end as len_in
from t_road r
join :"schema".place__build p on p.tier in ('upazila', 'city_corporation') and p.has_outline and ST_Intersects(p.geom, r.geom);

drop table if exists :"schema".road__build;
create table :"schema".road__build (
  road_code text primary key,
  name text,
  road_type text,
  geom geometry(MultiLineString, 4326) not null,
  length_m numeric(10, 1) not null,
  upazila_id text,
  district_id text,
  upazila_ids text[] not null,       -- every upazila the line touches, longest share first
  n_segments int not null,
  n_parts int not null,              -- separate pieces after joining segments end to end
  n_names int not null,              -- different names carried by its segments
  scattered boolean not null,        -- pieces lie much further apart than the road is long: do not trust as one line
  -- card RD1: 'file' (road_code is the 2014 file's nine-digit code), 'none' (a road of an uncoded
  -- unit: road_code is the 'lged2014:…' key, no LGED ID) or 'derived' (such a road whose unit step 36
  -- gave a prefix: code_derived is DeshMap's reading of the number, never proof of anything)
  code_basis text not null default 'file' check (code_basis in ('file', 'derived', 'none')),
  code_derived text check (code_derived ~ '^[0-9]{9}$'),
  unit_district text,                -- an uncoded road's unit as the 2014 file spells it
  unit_upazila text,
  unit_share numeric(4, 3),          -- an uncoded road: share of its line's length inside its unit's
                                     --   upazila (road_unit.place_id); 0 when it does not touch it
  code_refused text,                 -- step 36: why a road of basis 'none' has no derived code
                                     --   (the unit's status, or etl.road_code_refused's reason)
  check ((code_basis = 'file') = (road_code ~ '^[0-9]{9}$')),
  check ((code_basis = 'derived') = (code_derived is not null)),
  check (code_refused is null or code_basis = 'none')
);

insert into :"schema".road__build
select r.road_code, n.road_name, t.road_type, r.geom,
       round(ST_Length(r.geom::geography)::numeric, 1),
       pl.upazila_id, pl.district_id, coalesce(pl.upazila_ids, '{}'),
       r.n_segments, ST_NumGeometries(r.geom), coalesce(n.n_names, 0),
       ST_Length(ST_BoundingDiagonal(r.geom)::geography) > 1.5 * ST_Length(r.geom::geography) + 1000,
       case when u.road_code is null then 'file' else 'none' end, null, u.district, u.upazila, null, null
from t_road r
left join t_road_name n using (road_code)
left join t_road_type t using (road_code)
left join (select distinct road_code, district, upazila from t_seg where uncoded) u using (road_code)
left join (
  select road_code,
         (array_agg(place_id order by len_in desc, place_id))[1] as upazila_id,
         (array_agg(district_id order by len_in desc, place_id))[1] as district_id,
         array_agg(place_id order by len_in desc, place_id) as upazila_ids
  from t_road_place where len_in > 0 group by road_code
) pl using (road_code);

alter table :"schema".road__build
  add constraint road__build_upazila_fk foreign key (upazila_id) references :"schema".place__build (place_id),
  add constraint road__build_district_fk foreign key (district_id) references :"schema".place__build (place_id);

create index road__build_geom on :"schema".road__build using gist (geom);
create index road__build_upazila on :"schema".road__build (upazila_id);
create index road__build_district on :"schema".road__build (district_id);
analyze :"schema".road__build;

-- The 2014 file's units (district, upazila as it spells them), coded or not, and where their
-- segments lie: the upazila holding most of the segments that lie in an upazila outline (a segment
-- by a point on it; one in a city corporation's area, outside every upazila outline, is not counted,
-- as the hand-over of 25 Dec 2026 counted). bbs_prefix is the five-digit prefix the unit would have
-- if LGED numbered it as its majority upazila's census code says: LGED's division digit (the one the
-- coded units of that census division use, when they use one only) and the census district and
-- upazila digits of the P-code (BD + division + district + upazila). On the coded units it is the
-- file's own prefix for about nine in ten (349 of 380 on 25 Dec 2026; the rest are upazilas LGED
-- numbers itself, mostly newer ones, and units whose lines lie in another upazila than their code
-- says). Step 36 fills cited_* and status from the titles (etl.road_unit_status).
create temp table t_unit_seg as
select s.district, s.upazila, s.road_code is not null as coded, left(s.road_code, 5) as file_prefix, p.place_id, p.pcode
  from src.lged_road_segments s
  left join lateral (select p.place_id, p.pcode from :"schema".place__build p
                      where p.tier = 'upazila' and p.has_outline and ST_Intersects(p.geom, ST_PointOnSurface(s.geom))
                      order by p.place_id limit 1) p on true
 where s.district is not null and s.upazila is not null and s.geom is not null;

drop table if exists :"schema".road_unit__build;
create table :"schema".road_unit__build (
  district_2014 text not null,
  upazila_2014 text not null,
  coded boolean not null,            -- its segments carry the file's nine-digit codes
  file_prefix text,                  -- the first five digits of those codes (the most common)
  n_segments int not null,
  n_in_upazila int not null,         -- segments lying in some upazila outline
  place_id text,                     -- the upazila holding most of them
  share numeric(4, 3),               -- its share of n_in_upazila
  bbs_prefix text,                   -- LGED division digit + census district and upazila digits
  cited_prefix text,                 -- step 36: the prefix the titles of works in place_id cite most
  cited_n int,                       --   its citations, and all citations there
  cited_total int,
  status text,                       -- step 36: 'file' | 'derived' | why not (etl.road_unit_status)
  derived_prefix text,               -- step 36: the prefix its roads' code_derived start with
  primary key (district_2014, upazila_2014)
);

insert into :"schema".road_unit__build (district_2014, upazila_2014, coded, file_prefix, n_segments, n_in_upazila, place_id, share, bbs_prefix)
with per_place as (
  select district, upazila, place_id, pcode, count(*) as n
    from t_unit_seg where place_id is not null group by 1, 2, 3, 4
), unit as (
  select district, upazila, bool_or(coded) as coded, mode() within group (order by file_prefix) as file_prefix,
         count(*) as n_segments, count(place_id) as n_in_upazila
    from t_unit_seg group by 1, 2
), top as (
  select distinct on (district, upazila) district, upazila, place_id, pcode, n
    from per_place order by district, upazila, n desc, place_id
), unit_top as (
  select u.*, t.place_id, t.pcode, t.n from unit u left join top t using (district, upazila)
), div as (
  -- LGED's division digit for each census division (characters 3-4 of the P-code), from the coded units
  select substr(pcode, 3, 2) as bbs_div, min(left(file_prefix, 1)) as digit
    from unit_top where coded and length(pcode) = 8 group by 1 having count(distinct left(file_prefix, 1)) = 1
)
select u.district, u.upazila, u.coded, u.file_prefix, u.n_segments, u.n_in_upazila, u.place_id,
       round(u.n::numeric / nullif(u.n_in_upazila, 0), 3),
       case when length(u.pcode) = 8 then div.digit || substr(u.pcode, 5, 4) end
  from unit_top u left join div on div.bbs_div = substr(u.pcode, 3, 2);
analyze :"schema".road_unit__build;

-- Each uncoded road's share inside its unit's upazila: the length of its line within that upazila's
-- outline over its whole length (both in degrees, as t_road_place measures them). A unit can pass the
-- share bar while some of its roads lie in the next upazila (the 2,599 rows the warehouse appended on
-- 25 Dec 2026 for four outline-named units have 174 in another outline); step 36 gives no derived
-- code to a road under 0.5 (etl.road_code_refused).
update :"schema".road__build r
   set unit_share = round(coalesce((select sum(tp.len_in) from t_road_place tp
                                     where tp.road_code = r.road_code and tp.place_id = u.place_id), 0)::numeric
                          / nullif(ST_Length(r.geom), 0)::numeric, 3)
  from :"schema".road_unit__build u
 where r.code_basis <> 'file' and u.district_2014 = r.unit_district and u.upazila_2014 = r.unit_upazila;
