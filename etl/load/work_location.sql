create table src_next.work_location (
  kind                    text not null,
  record_id               text not null,
  place_seq               smallint not null,
  n_places                smallint,
  precision               text,
  evidence                text,
  confidence              text,
  area_id                 text,
  district_area_id        text,
  district_en             text,
  upazila_area_id         text,
  upazila_en              text,
  union_area_id           text,
  road_code               text,
  road_in_map             boolean,
  lat                     double precision,
  lon                     double precision,
  matched_words           text,
  conflict                text,
  office_district_area_id text,
  office_district_en      text,
  differs_from_office     boolean,
  office_name             text,
  read_at                 timestamptz,
  -- record_id as a number, for joins to egp_contracts.id / egp_tender_detail.tender_id /
  -- egp_app_plan_line.id without casting on every row
  record_no               bigint generated always as
                            (case when record_id ~ '^\d{1,18}$' then record_id::bigint end) stored
);
comment on table src_next.work_location is
  'Where the work of each contract, tender and plan package is done, one row per place (warehouse public.work_location, rebuilt nightly). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.work_location add primary key (kind, record_id, place_seq);
create index on src_next.work_location (kind, record_no);
analyze src_next.work_location;
