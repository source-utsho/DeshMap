create table src_next.rhd_work_package (
  layer_name text not null, objectid bigint not null, package_no text not null,
  package_key text not null, road_no text, start_chainage_km double precision,
  end_chainage_km double precision, division text, geometry text, geometry_type text,
  in_bangladesh_box boolean, fetched_at timestamptz
);
comment on table src_next.rhd_work_package is
  'RHD work packages on RHD GIS, layer PMP_All, rows with a package number (warehouse public.rhd_work_package). Licence rhd-gis: never in a bulk file or the API. See docs/SOURCE.md.';
-- @after-copy
alter table src_next.rhd_work_package add primary key (layer_name, objectid);
-- GeoJSON text in the copy keeps the export a plain COPY; the engine wants a geometry.
alter table src_next.rhd_work_package add column geom geometry(Geometry, 4326);
update src_next.rhd_work_package set geom = ST_SetSRID(ST_GeomFromGeoJSON(geometry), 4326)
 where geometry is not null;
alter table src_next.rhd_work_package drop column geometry;
create index on src_next.rhd_work_package (package_key);
analyze src_next.rhd_work_package;
