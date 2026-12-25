-- Step 90: search columns, the indexes the app's queries use, pub_next.load_log, statistics.
--
-- Search (docs/DATA.md "Build as built"): tsvector columns with the 'simple' configuration (no
-- stemming: titles mix English and Bangla) plus trigram indexes for prefix / fuzzy matching:
--   work.search       title, Bangla title, both headlines, package numbers, tender ids of members
--   firm.search       display name and name key;   trigram on firm.name_norm
--   office.search     name, organisation;          trigram on lower(office.name)
--   place_alias       trigram index from etl/places (alias_norm, normalised with public.dm_norm)
--   work titles       trigram on lower(work.title_en) and work.title_bn

\timing on

-- work.search is filled when the work is built (step 50)
update pub_next.firm set search = to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(name_norm, ''));
update pub_next.office set search = to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(organization, ''));

-- work ------------------------------------------------------------------------------------------
create unique index if not exists work_anchor on pub_next.work (anchor_record_id);
create index if not exists work_search on pub_next.work using gin (search);
create index if not exists work_title_trgm on pub_next.work using gin (lower(title_en) gin_trgm_ops);
create index if not exists work_title_bn_trgm on pub_next.work using gin (title_bn gin_trgm_ops) where title_bn is not null;
-- "title_en ilike '%…%'" (case-insensitive without lower()): pg_trgm folds case itself, so a
-- trigram index on the plain column serves ILIKE; without it the query read every work (208 ms
-- for a rare word; third independent check, 9 Dec 2026)
create index if not exists work_title_ilike_trgm on pub_next.work using gin (title_en gin_trgm_ops) where title_en is not null;
create index if not exists work_firm on pub_next.work (firm_id, signed_at desc) where firm_id is not null;
create index if not exists work_office on pub_next.work (office_id, stage_at desc nulls last);
create index if not exists work_stage on pub_next.work (stage, stage_at desc nulls last);
create index if not exists work_office_district_unplaced on pub_next.work (office_district_id, stage_at desc nulls last) where best_precision = 6;

-- feed of a place: works by place + stage, newest first (union_id = union or pourashava)
create index if not exists work_place_district_feed on pub_next.work_place (district_id, stage, sort_date desc nulls last, work_id);
create index if not exists work_place_upazila_feed on pub_next.work_place (upazila_id, stage, sort_date desc nulls last, work_id) where upazila_id is not null;
create index if not exists work_place_union_feed on pub_next.work_place (union_id, stage, sort_date desc nulls last, work_id) where union_id is not null;
create index if not exists work_place_place on pub_next.work_place (place_id, precision);
create index if not exists work_place_record on pub_next.work_place (record_id);
-- map tiles: pins and road lines by bounding box
create index if not exists work_place_geom on pub_next.work_place using gist (geom) where geom is not null;

-- firm and office -------------------------------------------------------------------------------
create index if not exists firm_search on pub_next.firm using gin (search);
create index if not exists firm_name_trgm on pub_next.firm using gin (name_norm gin_trgm_ops);
-- fuzzy firm search as nearest names first: "order by name_norm <-> $1 limit 10" walks this GiST
-- index and stops after ten; "name_norm % $1 order by similarity(…) desc" must score every
-- candidate (24,611 for "rahman enterprise": 104-188 ms)
create index if not exists firm_name_knn on pub_next.firm using gist (name_norm gist_trgm_ops);
create index if not exists office_name_knn on pub_next.office using gist (lower(name) gist_trgm_ops);
create index if not exists firm_name_prefix on pub_next.firm (name_norm text_pattern_ops);
create index if not exists office_search on pub_next.office using gin (search);
create index if not exists office_name_trgm on pub_next.office using gin (lower(name) gin_trgm_ops);
create index if not exists office_district on pub_next.office (district_id);
create index if not exists record_kind_signed on pub_next.record (firm_id, signed_at desc) where kind = 'contract';

-- load_log: what each refresh read and loaded (from src.load_log, kept across runs)
drop table if exists pub_next.load_log;
create table pub_next.load_log as
select run_id, mode, object as source, started_at, finished_at, rows_exported as rows_read, rows_loaded,
       rows_total, high_water, status
  from src.load_log;
create index on pub_next.load_log (source, finished_at desc);

-- which rules built this pub (etl.rules_md5; checked by the hourly update, tenders.sh); build_id,
-- build_mode and steps (which run made each step) are filled in by build.sh after this step, and
-- read by `etl/refresh.sh from` (etl/build/from.sh); swap.sh refuses build_mode 'unverified'
drop table if exists pub_next.build_info;
create table pub_next.build_info as
select now() as built_at, (select today from bld.build_day) as build_day, etl.rules_md5() as rules_md5,
       (select max(finished_at) from src.load_log where mode = 'full') as src_loaded_at,
       null::text as build_id, null::text as build_mode, null::jsonb as steps;

comment on table pub_next.record is 'One row per source record (T- tender, C- contract, P- plan package, L- portal work, G- ADP project). Built by etl/build; see docs/DATA.md.';
comment on table pub_next.work is 'One piece of work: plan package + tenders + contracts linked. Built by etl/build; see docs/DATA.md.';
comment on table pub_next.work_place is 'Places of a work with honest precision P1-P6 (docs/DATA.md §5). union_id = union or pourashava.';
comment on table pub_next.firm is 'Winning firms: e-GP tenderer account, else normalised name. Built by etl/build.';
comment on table pub_next.office is 'Buying offices: hash of organisation + office name. Built by etl/build.';
comment on table pub_next.indicator is 'Neutral data-derived notes (docs/SPEC.md feature 7). Thresholds: etl.threshold().';

analyze pub_next.record; analyze pub_next.work; analyze pub_next.work_place; analyze pub_next.firm;
analyze pub_next.office; analyze pub_next.indicator; analyze pub_next.place_stat; analyze pub_next.place_summary;

\echo step 90 tables in pub_next
select c.relname as table_name, c.reltuples::bigint as rows_estimate,
       pg_size_pretty(pg_total_relation_size(c.oid)) as size
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'pub_next' and c.relkind = 'r' order by c.relname;
