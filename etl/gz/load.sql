-- gz runner, step 1: the staging schema gz_next and its raw tables (filled by run.sh with \copy
-- from the files etl/gz/export.sh wrote). Everything in gz_next is dropped and rebuilt; gz itself
-- is replaced only by swap.sql after check.sql passed.
drop schema if exists gz_next cascade;
create schema gz_next;

create table gz_next.raw_snapshot (snapshot_id bigint, source_id text, file_name text, url text, sha256 text,
  source_date text, collected_at timestamptz, licence_id text, licence_title text, licence_url text,
  attribution text, licence_note text, rows_total bigint);

create table gz_next.raw_osm (osm_type text, osm_id bigint, kind text, kind_group text, name text, name_bn text,
  name_en text, alt_name text, official_name text, old_name text, short_name text, addr_union text, addr_ward text,
  addr_city text, addr_district text, source_tag text, source_name text, amenity text, building text, religion text,
  healthcare text, office text, place text, bridge text, waterway text, isced_level text, osm_timestamp timestamptz,
  geom_type text, geom text, lon float8, lat float8, snapshot_id bigint);

-- sch_b_addr_bn / _ok are added by etl/gz/bijoy.py (the survey's legacy Bangla decoded)
create table gz_next.raw_lged_edu (row_no int, gps_id text, mark text, sch_type text, sch_name text, sch_b_addr text,
  vill_name text, post text, upz_code text, upz_name text, dist_name text, sch_code text, survey_date date,
  lon float8, lat float8, snapshot_id bigint, sch_b_addr_bn text, sch_b_addr_bn_ok text);

create table gz_next.raw_banbeis (eiin text, survey_year int, name text, institute_type text, education_level text,
  division text, district text, thana text, management text);

create table gz_next.raw_dghs (facility_id int, code text, name text, name_bn text, facility_type text, division text,
  district text, city_corporation text, upazila text, paurasava text, union_name text);

-- DGHS's coordinates of its facilities (card K2d; export.sh: points given and inside Bangladesh only)
create table gz_next.raw_dghs_loc (facility_id int, code text, coord_status text, lat float8, lon float8, coord_text text,
  shared_point bool, point_facilities int, in_own_district bool, in_own_upazila bool, updated_date text, fetched_date date);

-- Survey of Bangladesh NSDI named points (export.sh: no remarks, no election offices)
create table gz_next.raw_nsdi (layer text, objectid bigint, f_type text, f_name text, name_is_generic bool, lon float8,
  lat float8, source_portal_id text, source_version text, source_sha256 text, source_date date, licence text);

-- the government compounds' hand-kept lists (etl/gz/compound_named.tsv, compound_review.tsv; names,
-- OpenStreetMap ids and decisions only, never coordinates), read by build_compound.sql
create table gz_next.compound_named (key text primary key, name_en text not null, name_bn text not null,
  district_id text not null, feature_re text not null, title_re text not null);
create table gz_next.compound_review (compound_id text primary key, feature_id text,
  decision text not null check (decision in ('accepted', 'rejected')), reason text not null);
