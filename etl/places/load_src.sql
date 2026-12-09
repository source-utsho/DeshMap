-- Raw copies of the place sources, schema src. Rebuilt from the export files on every run.
-- Each table is created here empty as src.<name>__load; run.sh then streams the CSVs in with
-- \copy and calls load_src_finish.sql, which turns the GeoJSON text into geometry and only then
-- replaces the live src.<name> tables, all in one transaction. A failure part-way leaves the
-- previous src tables whole (only the __load tables are half-filled), and no CASCADE: a view
-- someone puts on a src table makes the swap fail loudly instead of being dropped silently.

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema if not exists src;

drop table if exists src.area__load;
create table src.area__load (
  area_id text primary key,
  tier text not null,
  parent_id text,
  pcode text,
  pcode_source text,
  pcode_conf text,
  name_bn text not null,
  name_en text not null,
  population int,
  status text not null,
  status_note text,
  successor_id text,
  status_since text
);

drop table if exists src.area_alias__load;
create table src.area_alias__load (
  alias_norm text not null,
  tier text not null,
  area_id text,
  source text not null
);

drop table if exists src.hdx_admin_unit__load;
create table src.hdx_admin_unit__load (
  edition text not null,
  adm_level int,
  pcode text not null,
  name text,
  parent_pcode text,
  area_sqkm numeric,
  valid_on date,
  center_lat float8,
  center_lon float8,
  primary key (edition, pcode)
);

drop table if exists src.hdx_admin_population__load;
create table src.hdx_admin_population__load (
  adm_level int,
  pcode text primary key,
  name text,
  parent_pcode text,
  year int,
  female bigint,
  male bigint,
  total bigint
);

-- geoBoundaries ADM4 (unions), as held by the warehouse: a name and an outline, no P-code.
drop table if exists src.hdx_boundary_shape__load;
create table src.hdx_boundary_shape__load (
  adm_level int,
  shape_name text,
  shape_id text primary key,
  geometry_type text,
  geometry text
);

drop table if exists src.lged_road_segments__load;
create table src.lged_road_segments__load (
  id int primary key,
  district text,
  upazila text,
  road_name text,
  road_type text,
  len_km real,
  lgedcode int,
  road_code text,
  geom text
);

drop table if exists src.work_location_road__load;
create table src.work_location_road__load (road_code text primary key);

-- COD-AB v03 outlines read from the zip on disk (levels 1-3 in one table).
drop table if exists src.cod_ab_shape__load;
create table src.cod_ab_shape__load (
  adm_level int not null,
  pcode text primary key,
  name text,
  parent_pcode text,
  area_sqkm numeric,
  center_lat float8,
  center_lon float8,
  valid_on date,
  geometry text
);

-- The upazila / city-corporation outlines already keyed by area_id. Used as the key that says
-- which COD-AB ADM3 shape is which area, not as the outline itself (see build_place.sql).
drop table if exists src.engine_shape__load;
create table src.engine_shape__load (
  area_id text primary key,
  geometry text
);
