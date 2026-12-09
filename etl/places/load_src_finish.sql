-- Turns the GeoJSON text loaded by run.sh into geometry columns and drops the text, then puts the
-- src.<name>__load tables in place of src.<name> in one transaction (see load_src.sql).

\set ON_ERROR_STOP on
set client_min_messages = warning;

alter table src.cod_ab_shape__load add column geom geometry(MultiPolygon, 4326);
update src.cod_ab_shape__load
   set geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(geometry), 4326)), 3));
alter table src.cod_ab_shape__load drop column geometry;
create index on src.cod_ab_shape__load using gist (geom);

alter table src.engine_shape__load add column geom geometry(MultiPolygon, 4326);
update src.engine_shape__load
   set geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(geometry), 4326)), 3));
alter table src.engine_shape__load drop column geometry;

alter table src.hdx_boundary_shape__load add column geom geometry(MultiPolygon, 4326);
update src.hdx_boundary_shape__load
   set geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(
                ST_SnapToGrid(ST_SetSRID(ST_GeomFromGeoJSON(geometry), 4326), 0.000001)), 3));
alter table src.hdx_boundary_shape__load drop column geometry;
create index on src.hdx_boundary_shape__load using gist (geom);

-- Road segments: 59 of 383,280 are MultiLineString, the rest LineString; 5 decimals in the source.
alter table src.lged_road_segments__load add column line geometry(Geometry, 4326);
update src.lged_road_segments__load set line = ST_SetSRID(ST_GeomFromGeoJSON(geom), 4326);
alter table src.lged_road_segments__load drop column geom;
alter table src.lged_road_segments__load rename column line to geom;
create index on src.lged_road_segments__load (road_code);

analyze src.area__load;
analyze src.area_alias__load;
analyze src.hdx_admin_unit__load;
analyze src.hdx_admin_population__load;
analyze src.hdx_boundary_shape__load;
analyze src.lged_road_segments__load;
analyze src.work_location_road__load;
analyze src.cod_ab_shape__load;
analyze src.engine_shape__load;

begin;
do $$
declare t text; i record;
begin
  foreach t in array array['area', 'area_alias', 'hdx_admin_unit', 'hdx_admin_population', 'hdx_boundary_shape',
                           'lged_road_segments', 'work_location_road', 'cod_ab_shape', 'engine_shape'] loop
    execute format('drop table if exists src.%I', t);   -- no cascade: a dependent view stops the swap
    execute format('alter table src.%I rename to %I', t || '__load', t);
    -- index and key names are schema-wide: give them the live table's name, so the next run's
    -- __load table can use its own
    for i in select c.relname from pg_index x join pg_class c on c.oid = x.indexrelid
              where x.indrelid = format('src.%I', t)::regclass and c.relname like '%\_\_load%' loop
      execute format('alter index src.%I rename to %I', i.relname, replace(i.relname, '__load', ''));
    end loop;
  end loop;
end $$;
commit;
