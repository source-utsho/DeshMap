create table src_next.lgcrrp_scheme (
  scheme_id bigint not null, unit_id integer not null, unit_name text, district_id integer,
  district_name text, division_id integer, division_name text, package_id bigint, package_name text,
  scheme_name text, sector text, sub_sector text, work_type text, contracted_amount_bdt numeric,
  agreement_date date, commencement_date date, planned_completion_date date,
  actual_completion_date date, length_unit text, scheme_length_m double precision,
  map_length_m double precision, drawn_m double precision, geo_tags_correct boolean, lines text,
  markers text, n_lines integer not null, n_markers integer not null, in_bangladesh_box boolean,
  photo_before boolean not null, photo_before_lat double precision, photo_before_lon double precision,
  photo_before_taken_at text,
  photo_during boolean not null, photo_during_lat double precision, photo_during_lon double precision,
  photo_during_taken_at text,
  photo_final boolean not null, photo_final_lat double precision, photo_final_lon double precision,
  photo_final_taken_at text
);
comment on table src_next.lgcrrp_scheme is
  'LGED urban programme (LGCRRP MIS) schemes with the town engineer''s drawing, copied once on 25 Dec 2026 (warehouse public.lgcrrp_scheme, frozen). Licence lgcrrp-mis: a private matching aid; never in a file or an API. See docs/SOURCE.md.';
-- @after-copy
alter table src_next.lgcrrp_scheme add primary key (scheme_id);
-- GeoJSON text in the copy keeps the export a plain COPY; the engine wants geometries.
alter table src_next.lgcrrp_scheme add column line_geom geometry(MultiLineString, 4326),
  add column marker_geom geometry(MultiPoint, 4326);
update src_next.lgcrrp_scheme
   set line_geom = case when lines is not null then ST_SetSRID(ST_GeomFromGeoJSON(lines), 4326) end,
       marker_geom = case when markers is not null then ST_SetSRID(ST_GeomFromGeoJSON(markers), 4326) end
 where lines is not null or markers is not null;
alter table src_next.lgcrrp_scheme drop column lines, drop column markers;
-- the join key (docs/SOURCE.md "lgcrrp_scheme"): the package number in capitals, spaces dropped
create index on src_next.lgcrrp_scheme (upper(regexp_replace(package_name, '\s+', '', 'g')));
analyze src_next.lgcrrp_scheme;
