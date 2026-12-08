-- Turns the GeoJSON text loaded by run.sh into geometry columns and drops the text.

\set ON_ERROR_STOP on
set client_min_messages = warning;

alter table src.cod_ab_shape add column geom geometry(MultiPolygon, 4326);
update src.cod_ab_shape
   set geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(geometry), 4326)), 3));
alter table src.cod_ab_shape drop column geometry;
create index on src.cod_ab_shape using gist (geom);

alter table src.engine_shape add column geom geometry(MultiPolygon, 4326);
update src.engine_shape
   set geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(geometry), 4326)), 3));
alter table src.engine_shape drop column geometry;

alter table src.hdx_boundary_shape add column geom geometry(MultiPolygon, 4326);
update src.hdx_boundary_shape
   set geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(
                ST_SnapToGrid(ST_SetSRID(ST_GeomFromGeoJSON(geometry), 4326), 0.000001)), 3));
alter table src.hdx_boundary_shape drop column geometry;
create index on src.hdx_boundary_shape using gist (geom);

-- Road segments: 59 of 383,280 are MultiLineString, the rest LineString; 5 decimals in the source.
alter table src.lged_road_segments add column line geometry(Geometry, 4326);
update src.lged_road_segments set line = ST_SetSRID(ST_GeomFromGeoJSON(geom), 4326);
alter table src.lged_road_segments drop column geom;
alter table src.lged_road_segments rename column line to geom;
create index on src.lged_road_segments (road_code);

analyze src.area;
analyze src.area_alias;
analyze src.hdx_admin_unit;
analyze src.hdx_admin_population;
analyze src.hdx_boundary_shape;
analyze src.lged_road_segments;
analyze src.work_location_road;
analyze src.cod_ab_shape;
analyze src.engine_shape;
