-- Representative app queries, for EXPLAIN ANALYZE after a build (docs/DATA.md "Build as built").
--   docker exec -i deshmap-pg psql -X -U deshmap -d deshmap -v schema=pub -f - < etl/check/queries.sql
-- The place ids, firm and office are picked from the data so the file runs on any build.
\set ON_ERROR_STOP on
\timing on
set search_path = :schema, public;

select upazila_id as upz from work_place where upazila_id is not null group by 1 order by count(*) desc limit 1 offset 40 \gset
select district_id as dist from work_place where district_id is not null group by 1 order by count(*) desc limit 1 offset 10 \gset
select firm_id as firm from firm order by n_contracts desc limit 1 offset 50 \gset
select office_id as office from office order by n_works desc limit 1 offset 50 \gset
select anchor_record_id as rec from work where n_records >= 3 limit 1 offset 1000 \gset

\echo 1. place feed: works under way in an upazila, newest first, first page of 20 cards
explain (analyze, buffers, costs off)
select w.work_id, w.anchor_record_id, w.headline_bn, w.stage, w.overdue, w.value_taka, w.value_kind, w.stage_at,
       w.best_precision, w.firm_id, w.office_id
  from work w
 where w.work_id in (select wp.work_id from work_place wp
                      where wp.upazila_id = :'upz' and wp.stage = 'under_way'
                      order by wp.sort_date desc nulls last limit 20)
 order by w.stage_at desc nulls last;

\echo 2. place feed: tenders open now in a district, closing soonest first
explain (analyze, buffers, costs off)
select w.work_id, w.headline_bn, w.closes_at, w.estimate_taka
  from work_place wp join work w using (work_id)
 where wp.district_id = :'dist' and wp.stage = 'tender_open'
 order by wp.sort_date asc limit 20;

\echo 3. work page: any member record id -> the work, its records, places and indicators
explain (analyze, buffers, costs off)
select w.*, (select json_agg(r order by r.kind) from record r where r.work_id = w.work_id) as records,
       (select json_agg(p order by p.seq) from work_place p where p.work_id = w.work_id) as places,
       (select json_agg(i) from indicator i where i.work_id = w.work_id) as indicators
  from work w where w.work_id = (select work_id from record where record_id = :'rec');

\echo 4. firm page: works of a firm, newest contract first
explain (analyze, buffers, costs off)
select work_id, headline_bn, stage, contract_taka, signed_at from work
 where firm_id = :firm order by signed_at desc limit 50;

\echo 5. office page: works of an office by date
explain (analyze, buffers, costs off)
select work_id, headline_bn, stage, value_taka, stage_at from work
 where office_id = :office order by stage_at desc nulls last limit 50;

\echo 6. map tiles: pins and road lines in a z12 tile around Dhaka
explain (analyze, buffers, costs off)
select wp.work_id, wp.precision, wp.stage, st_asmvtgeom(st_transform(wp.geom, 3857),
         st_transform(st_makeenvelope(90.35, 23.70, 90.44, 23.79, 4326), 3857)) as g
  from work_place wp
 where wp.geom && st_makeenvelope(90.35, 23.70, 90.44, 23.79, 4326) and wp.precision in (1, 2);

\echo 7. search: works by title words, firms and offices by name, places by prefix
explain (analyze, buffers, costs off)
select work_id, headline_bn from work where search @@ plainto_tsquery('simple', 'kapasia road') limit 20;
explain (analyze, buffers, costs off)
select firm_id, name from firm order by name_norm <-> 'rahman enterprise' limit 10;
\echo    (the slow form, for comparison: every candidate is scored)
explain (analyze, buffers, costs off)
select firm_id, name from firm where name_norm % 'rahman enterprise' order by similarity(name_norm, 'rahman enterprise') desc limit 10;
explain (analyze, buffers, costs off)
select work_id, headline_bn from work where title_en ilike '%rajarhat%' limit 20;
explain (analyze, buffers, costs off)
select office_id, name from office where lower(name) like '%lged%narsingdi%' limit 10;
explain (analyze, buffers, costs off)
select place_id, alias from place_alias where alias_norm like public.dm_norm('kapas') || '%' limit 10;

\echo 8. works of a district with no place (listed under the buying office's district), newest first
\echo    (the index is stage_at DESC NULLS LAST: a query must say "nulls last" to use it; without it
\echo    Postgres sorts NULLs first and scans every unplaced work of the district, 0.6 s for Dhaka)
explain (analyze, buffers, costs off)
select work_id, headline_bn, stage, stage_at from work
 where office_district_id = :'dist' and best_precision = 6
 order by stage_at desc nulls last limit 20;
