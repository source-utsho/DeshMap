-- Builds <schema>.road__build: one line per LGED road code in src.lged_road_segments (about 70,000),
-- not only the ~25,600 codes some work_location record is placed on (road_in_map): a title that
-- cites a road the warehouse did not match can then be drawn on it (docs/LOCATE.md, method 1,
-- 36_locate.sql). run.sh swaps it in as <schema>.road. Needs <schema>.place__build.

\set ON_ERROR_STOP on
set client_min_messages = warning;
set work_mem = '256MB';

-- Segments of every road. 18 segments in the source are a single point or otherwise broken; they
-- are left out, and a road made only of such segments gets no row.
create temp table t_seg as
select s.road_code, s.road_name, s.road_type, s.len_km, d.geom
from src.lged_road_segments s
cross join lateral (select (ST_Dump(s.geom)).geom) d
where s.road_code ~ '^[0-9]{9}$' and GeometryType(d.geom) = 'LINESTRING' and ST_NPoints(d.geom) >= 2 and ST_IsValid(d.geom) and ST_Length(d.geom) > 0;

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
  scattered boolean not null         -- pieces lie much further apart than the road is long: do not trust as one line
);

insert into :"schema".road__build
select r.road_code, n.road_name, t.road_type, r.geom,
       round(ST_Length(r.geom::geography)::numeric, 1),
       pl.upazila_id, pl.district_id, coalesce(pl.upazila_ids, '{}'),
       r.n_segments, ST_NumGeometries(r.geom), coalesce(n.n_names, 0),
       ST_Length(ST_BoundingDiagonal(r.geom)::geography) > 1.5 * ST_Length(r.geom::geography) + 1000
from t_road r
left join t_road_name n using (road_code)
left join t_road_type t using (road_code)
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
