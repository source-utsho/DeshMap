create table src_next.researched_footprint (
  row_id text not null, batch text not null, work_id text not null, record_id text,
  record_tie_basis text, tender_id text, package_no text, tender_ids_all text, package_nos_all text,
  class text not null, footprint_class text, reader_kind text, lon text, lat text, stated_as text,
  printed_decimals text, list_name text, list_id text, km_from text, km_to text, source_type text,
  source_host text, quote_withheld boolean not null, reader_confidence text, audit_quote text,
  audit_ties text, audit_position text, audit_inside text, audit_usable boolean not null,
  held boolean not null, retender boolean not null, coarse_kind text, pt_upazila_id text,
  pt_union_id text, work_upazila_ids text, pt_in_work_upazila boolean,
  near_nsdi_m double precision, near_nsdi_id text, near_dghs_m double precision, near_dghs_id text,
  near_osm_m double precision, near_osm_id text, near_overture_m double precision,
  near_overture_id text, near_sitelist_m double precision, near_sitelist_id text,
  shared_point_n integer, near_admin_centre_m double precision, line_crosses_work_upazila boolean,
  value_crore numeric, best_precision_today text, prepared_at timestamptz not null,
  lon_num double precision, lat_num double precision, in_latest_file boolean not null,
  first_loaded_at timestamptz not null, loaded_at timestamptz not null,
  source_file_sha256 text not null, parser text not null
);
comment on table src_next.researched_footprint is
  'Audited footprints of researched contracts (warehouse public.researched_footprint, card S23; DeshMap card RF1): one row per finding, held rows and free text left out. Facts, not verdicts about drawing. Never in a file or an API. See docs/SOURCE.md.';
-- @after-copy
-- The checks refuse the whole file (the copy then stops and src keeps the last good copy): a row
-- that breaks one is a change of the table's meaning, which needs a card, not a silent load.
-- Errors name the check and row ids only, never a position. No row count is assumed: the table
-- grows at every reading checkpoint, and refresh.sh already requires exported = loaded.
do $checks$
declare
  bad text;
  checks constant text[][] := array[
    -- batches: pilot, then t1 to t9 (S23 Amendment 2)
    ['unknown batch', $$batch !~ '^(pilot|t[1-9])$'$$],
    ['held row (decision D2: never copied)', $$held$$],
    ['unknown class', $$class not in ('point', 'line_by_id', 'outline_by_id', 'stretch_described',
                                       'line_described', 'other')$$],
    ['unknown list', $$list_name not in ('gz_feature', 'osm', 'overture', 'wikidata', 'site_list',
                                         'lgcrrp_scheme', 'pub_place', 'pub_road', 'rhd_road_line',
                                         'document')$$],
    ['point without a position', $$class = 'point' and (lon_num is null or lat_num is null)$$],
    ['half a position', $$(lon_num is null) <> (lat_num is null)$$],
    -- the same box as the warehouse's loader and DeshMap's typed pins
    ['position outside the country box',
     $$lon_num is not null and not (lat_num between 20.5 and 26.7 and lon_num between 88.0 and 92.7)$$],
    -- a km mark is a decimal number of kilometres or empty; anything else is a different notation
    ['km mark not a number', $$km_from !~ '^[0-9]+(\.[0-9]+)?$' or km_to !~ '^[0-9]+(\.[0-9]+)?$'$$],
    -- columns that hold codes, never free text (the warehouse's loader holds four of them to this)
    ['text in a code column', $$concat_ws('|', record_tie_basis, footprint_class, reader_kind, stated_as,
        printed_decimals, source_type, reader_confidence, audit_quote, audit_ties, audit_position,
        audit_inside, coarse_kind, best_precision_today) !~ '^[A-Za-z0-9_/ |-]*$'
      or greatest(length(record_tie_basis), length(footprint_class), length(reader_kind),
        length(stated_as), length(printed_decimals), length(source_type), length(reader_confidence),
        length(audit_quote), length(audit_ties), length(audit_position), length(audit_inside),
        length(coarse_kind), length(best_precision_today)) > 24$$],
    ['host name not a host name', $$source_host !~ '^[a-z0-9.-]{1,253}$'$$]
  ];
  c text[];
begin
  foreach c slice 1 in array checks loop
    execute format('select string_agg(row_id, '', '' order by row_id) from (select row_id
                      from src_next.researched_footprint where coalesce((%s), false) limit 3) x', c[2])
      into bad;
    if bad is not null then
      raise exception 'researched_footprint: % (first rows: %)', c[1], bad;
    end if;
  end loop;
end
$checks$;
-- a duplicate row id fails here, naming the id
alter table src_next.researched_footprint add primary key (row_id);
-- rows join DeshMap by record_id, never by work_id (PLAN decision 1)
create index on src_next.researched_footprint (record_id);
analyze src_next.researched_footprint;
