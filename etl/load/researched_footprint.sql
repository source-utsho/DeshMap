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
-- refresh.sh's COPY names the file's own header, so a column missing from the file would load as
-- empty. Until the copy is in, every column's default refuses the file instead (removed after it).
create function src_next.researched_footprint_missing(col text) returns text
language plpgsql as $f$
begin
  raise exception 'researched_footprint: the file has no column % (its header is not the load''s column list)', col;
end
$f$;
do $d$
declare c record;
begin
  for c in select a.attname, format_type(a.atttypid, a.atttypmod) as t from pg_attribute a
            where a.attrelid = 'src_next.researched_footprint'::regclass and a.attnum > 0 and not a.attisdropped
  loop
    execute format('alter table src_next.researched_footprint alter column %I set default src_next.researched_footprint_missing(%L)::%s',
                   c.attname, c.attname, c.t);
  end loop;
end
$d$;
comment on table src_next.researched_footprint is
  'Audited footprints of researched contracts (warehouse public.researched_footprint, card S23; DeshMap card RF1): one row per finding, held rows and free text left out. Facts, not verdicts about drawing. Never in a file or an API. See docs/SOURCE.md.';
-- @after-copy
do $d$
declare c record;
begin
  for c in select a.attname from pg_attribute a
            where a.attrelid = 'src_next.researched_footprint'::regclass and a.attnum > 0 and not a.attisdropped
  loop
    execute format('alter table src_next.researched_footprint alter column %I drop default', c.attname);
  end loop;
end
$d$;
drop function src_next.researched_footprint_missing(text);
-- The sources lane reloads this table several times a day and may add a batch, a class or a list at
-- any reload. A row that breaks a per-row check is LEFT OUT (it can then never draw: the fail-closed
-- direction) and the copy goes on; one warning line per check with its count and up to three row
-- ids, then the total, go to the load log, and the counts to the table's comment (for the nightly).
-- What refuses the whole file is a fault of the file or of DeshMap's export: a duplicate row id, a
-- held row (the export's own filter failed), a header that is not the column list (above), and more
-- than 20% of the rows left out. Messages name checks and row ids, never a position.
-- refresh.sh's "exported = loaded" compares the COPY's count, before any row is left out, so it
-- stays whole; src.load_log's rows_loaded is that count too.
do $checks$
declare
  checks constant text[][] := array[
    -- batches: pilot, then t1 to t9 (S23 Amendment 2)
    ['unknown batch', $$batch !~ '^(pilot|t[1-9])$'$$],
    ['unknown class', $$class not in ('point', 'line_by_id', 'outline_by_id', 'stretch_described',
                                       'line_described', 'other')$$],
    ['unknown list', $$list_name not in ('gz_feature', 'osm', 'overture', 'wikidata', 'site_list',
                                         'lgcrrp_scheme', 'pub_place', 'pub_road', 'rhd_road_line',
                                         'document')$$],
    ['point without a position', $$class = 'point' and (lon_num is null or lat_num is null)$$],
    ['half a position', $$(lon_num is null) <> (lat_num is null)$$],
    -- the position as text is a plain decimal (a reader's words never ride along in it)
    ['position text not a number', $$lon !~ '^-?[0-9]+(\.[0-9]+)?$' or lat !~ '^-?[0-9]+(\.[0-9]+)?$'$$],
    -- the same box as the warehouse's loader and DeshMap's typed pins
    ['position outside the country box',
     $$lon_num is not null and not (lat_num between 20.5 and 26.7 and lon_num between 88.0 and 92.7)$$],
    -- a km mark is a decimal number of kilometres or empty; anything else is a different notation
    ['km mark not a number', $$km_from !~ '^[0-9]+(\.[0-9]+)?$' or km_to !~ '^[0-9]+(\.[0-9]+)?$'$$],
    -- columns that hold codes, never free text (the warehouse's loader holds four of them to this);
    -- no space: no real code has one, and a space lets short words and names through
    ['text in a code column', $$concat_ws('|', record_tie_basis, footprint_class, reader_kind, stated_as,
        printed_decimals, source_type, reader_confidence, audit_quote, audit_ties, audit_position,
        audit_inside, coarse_kind, best_precision_today) !~ '^[A-Za-z0-9_/|-]*$'
      or greatest(length(record_tie_basis), length(footprint_class), length(reader_kind),
        length(stated_as), length(printed_decimals), length(source_type), length(reader_confidence),
        length(audit_quote), length(audit_ties), length(audit_position), length(audit_inside),
        length(coarse_kind), length(best_precision_today)) > 24$$],
    -- a dotted host name, as the export cuts it
    ['host name not a host name',
     $$source_host !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' or length(source_host) > 253$$]
  ];
  c text[];
  bad text;
  n_check bigint;
  n_all bigint;
  n_out bigint;
  counts jsonb := '{}';
begin
  -- hard refusals first: they say the file itself is wrong
  select string_agg(row_id, ', ' order by row_id) into bad
    from (select row_id from src_next.researched_footprint group by row_id having count(*) > 1 limit 3) x;
  if bad is not null then
    raise exception 'researched_footprint: file refused: duplicate row id (first: %)', bad;
  end if;
  select string_agg(row_id, ', ' order by row_id) into bad
    from (select row_id from src_next.researched_footprint where held limit 3) x;
  if bad is not null then
    raise exception 'researched_footprint: file refused: held row, the export''s filter failed (first: %)', bad;
  end if;

  create temp table rf_left_out (row_id text not null, check_name text not null) on commit drop;
  foreach c slice 1 in array checks loop
    execute format('insert into rf_left_out select row_id, %L from src_next.researched_footprint
                     where coalesce((%s), false)', c[1], c[2]);
    get diagnostics n_check = row_count;
    if n_check > 0 then
      select string_agg(row_id, ', ' order by row_id) into bad
        from (select row_id from rf_left_out where check_name = c[1] order by row_id limit 3) x;
      raise warning 'researched_footprint: left out % rows: %: %', n_check, c[1], bad;
      counts := counts || jsonb_build_object(c[1], n_check);
    end if;
  end loop;
  select count(*) into n_all from src_next.researched_footprint;
  select count(distinct row_id) into n_out from rf_left_out;
  if n_out * 5 > n_all then
    raise exception 'researched_footprint: file refused: % of % rows would be left out (more than 20%%)',
      n_out, n_all;
  end if;
  delete from src_next.researched_footprint f using rf_left_out l where f.row_id = l.row_id;
  raise warning 'researched_footprint: left out % of % rows', n_out, n_all;
  -- the nightly reads the counts from here (the comment moves with the table into src)
  execute format('comment on table src_next.researched_footprint is %L',
    obj_description('src_next.researched_footprint'::regclass, 'pg_class')
      || ' Left out at the load: ' || jsonb_build_object('rows', n_all, 'left_out', n_out, 'checks', counts)::text);
end
$checks$;
alter table src_next.researched_footprint add primary key (row_id);
-- rows join DeshMap by record_id, never by work_id (PLAN decision 1)
create index on src_next.researched_footprint (record_id);
analyze src_next.researched_footprint;
