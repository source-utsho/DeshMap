create table src_next.rhd_road_line (
  layer_name text not null, objectid bigint not null, road_no text not null, road_name text,
  road_category text, start_chainage_km double precision, end_chainage_km double precision,
  length_km double precision, drawn_km double precision, division text, geometry text,
  geometry_type text, in_bangladesh_box boolean, fetched_at timestamptz
);
comment on table src_next.rhd_road_line is
  'RHD road lines with chainage, layer Highway_info_from_field_2025 (warehouse public.rhd_road_line). Licence rhd-gis: never in a bulk file or the API. See docs/SOURCE.md.';
-- @after-copy
alter table src_next.rhd_road_line add primary key (layer_name, objectid);
alter table src_next.rhd_road_line add column geom geometry(Geometry, 4326);
update src_next.rhd_road_line set geom = ST_SetSRID(ST_GeomFromGeoJSON(geometry), 4326)
 where geometry is not null;
alter table src_next.rhd_road_line drop column geometry;
create index on src_next.rhd_road_line (road_no, start_chainage_km);
analyze src_next.rhd_road_line;
