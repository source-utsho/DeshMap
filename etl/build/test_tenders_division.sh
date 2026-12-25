#!/usr/bin/env bash
# The hourly update (tenders.sql) and the nightly build (40_work_place.sql) put a new tender of a road
# zone or circle in the same district: that of the road division its title names. Runs both files as
# they are on invented tenders, in a throwaway database made from the live schema (no rows) and
# dropped at the end. By hand, when either file or their rules change:
#   etl/build/test_tenders_division.sh
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DB="deshmap_test_tdiv_$$"
pg() { docker exec -i -e PGOPTIONS="-c client_min_messages=error" deshmap-pg "$@"; }
dm() { pg psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d "$DB" "$@"; }
trap 'pg dropdb -U deshmap --if-exists "$DB"' EXIT
pg createdb -U deshmap -T template_postgis "$DB"
dm -c "create extension if not exists pg_trgm" -c "create extension if not exists fuzzystrmatch" \
   -c "create extension if not exists unaccent" -c "create extension if not exists pgcrypto"
# (objects the template has already are reported and left; the inserts below fail if one is missing)
pg pg_dump -U deshmap -d deshmap -s -n public -n src -n app -n etl -n pub \
  | pg psql -X -q -U deshmap -d "$DB" >/dev/null 2>&1 || true
dm -f - < "$HERE/00_rules.sql"

dm <<'SQL'
insert into pub.place (place_id, tier, parent_id, district_id, name_bn, name_en, slug, has_outline, status)
select 'D-' || n, 'district', null, null, 'জেলা ' || n, name, 'd' || n, false, 'current'
  from (values (1, 'Rajshahi'), (2, 'Natore'), (3, 'Naogaon')) v(n, name);
insert into pub.place (place_id, tier, parent_id, district_id, name_bn, name_en, slug, has_outline, status)
values ('U-1', 'upazila', 'D-3', 'D-3', 'উপজেলা', 'Alphapur', 'u1', false, 'current');
insert into pub.place_alias (alias_norm, place_id, alias, lang, source, tier)
select public.dm_norm(name_en), place_id, name_en, 'en', 'test', tier from pub.place;

create table public.tcase (tender_id bigint primary key, office text, title text, night text, expected text);
insert into public.tcase values
  -- night: what the warehouse reads for the tender by the next nightly build
  (1, 'Rajshahi Zone',         'Widening of Alpha-Beta-Gamma Road under Natore Road Division', 'no_location_yet', 'D-2'),
  (2, 'Rajshahi Zone',         'Widening of Rajshahi-Alpha-Beta Road under Road Division Natore', 'office_district_in_text', 'D-2'),
  (3, 'Rajshahi Circle',       'Widening of Alpha-Alphapur-Gamma Road under Road Division Naogaon', 'place_name_only_in_road_name', 'D-3'),
  (4, 'Rajshahi Zone',         'Drain on Alpha-Beta-Gamma Road under Road Division Naogaon & Natore', 'office_territory_district', 'D-2,D-3'),
  (5, 'Rajshahi Zone',         'Work under Rajshahi Road Division', 'office_district_in_text', 'D-1'),
  (6, 'Rajshahi Zone',         'Widening of Alpha-Beta-Gamma Road', 'no_location_yet', ''),
  (7, 'Rajshahi Road Division', 'Culvert under Natore Road Division', 'no_location_yet', ''),
  (8, 'Rajshahi Zone',         'Culvert under Upazila: Alphapur, Road Division Naogaon', 'title_upazila', 'U-1'),
  (9, 'Rajshahi Zone',         'Paint on Alpha-Beta-Gamma Road under Natore & Naogaon Road Division', 'office_district_road_name', 'D-2,D-3'),
  (10, 'Rajshahi Zone',        'Paint under Rajshahi & Natore Road Division', 'office_district_in_text', 'D-1,D-2'),
  (11, 'Rajshahi Zone',        'Culvert under Upazila: Alphapur, Natore & Naogaon Road Division', 'title_upazila', 'U-1');
insert into src.egp_tender_detail (tender_id, organization, procurement_nature, package, brief_description, captured_at)
select tender_id, 'Roads & Highways Department (RHD)', 'Works', 'T' || tender_id || ' ' || title, title, now() from public.tcase;
insert into src.egp_tender_status (tender_id, district_canonical, status) select tender_id, 'Rajshahi', 'live' from public.tcase;
insert into src.egp_award_detail (tender_id, procuring_entity) select tender_id, office from public.tcase;
SQL

dm -f - < "$HERE/views.sql"
dm -v since='2000-01-01 00:00+00' -f - < "$HERE/tenders.sql"
dm -c "drop view etl.v_tender_record, etl.v_tender_plan"

dm <<'SQL'
create table public.hourly as
select r.tender_id, string_agg(wp.place_id, ',' order by wp.seq) as places, min(wp.evidence) as evidence,
       min(w.district_id) as district_id, min(w.best_precision) as best_precision, min(w.headline_en) as headline_en
  from pub.record r join pub.work_place wp using (work_id) join pub.work w using (work_id) group by r.tender_id;
-- the night: the places as the warehouse and steps 30-35 leave them, then step 40 itself
create schema if not exists pub_next; create schema if not exists bld;
create table pub_next.place as select * from pub.place;
create table pub_next.place_alias as select * from pub.place_alias;
create table pub_next.record as select * from pub.record;
create table bld.place_up as
select place_id, tier, null::text as union_id, case when tier = 'upazila' then place_id end as upazila_id,
       coalesce(district_id, place_id) as district_id from pub_next.place;
create table bld.record_place (
  record_id text not null, precision smallint not null, place_id text, geom geometry(Geometry, 4326), road_code text,
  evidence text, confidence text, source text not null, differs_from_office bool, office_district_id text, conflict text,
  method text, feature_id text, licence text, role text, stretch_m int4range, how jsonb, corroborated_by text);
insert into bld.record_place (record_id, precision, place_id, evidence, confidence, source, office_district_id)
select 'T-' || tender_id,
       case when night in ('no_location_yet', 'place_name_only_in_road_name') then 6 when night = 'title_upazila' then 4 else 5 end,
       case when night = 'title_upazila' then 'U-1' when night like 'office%' then 'D-1' end,
       night, 'medium', case when night = 'title_upazila' then 'title_text' else 'warehouse' end,
       case when night <> 'no_location_yet' then 'D-1' end
  from public.tcase;
SQL
dm -f - < "$HERE/40_work_place.sql" >/dev/null

dm <<'SQL'
create table public.result as
select c.*, coalesce(h.places, '') as hourly, h.evidence, h.district_id, h.best_precision, h.headline_en,
       coalesce((select string_agg(wp.place_id, ',' order by wp.seq) from pub_next.record r join bld.work_place wp using (work_id)
                  where r.tender_id = c.tender_id), '') as nightly
  from public.tcase c left join public.hourly h using (tender_id);
select tender_id, office, night, expected, hourly, nightly, evidence, headline_en from public.result order by 1;
do $$
declare r record; bad int := 0;
begin
  for r in select * from public.result loop
    if (r.hourly, r.nightly) is distinct from (r.expected, r.expected)
       or r.district_id is distinct from (case when r.expected = 'U-1' then 'D-3' else nullif(split_part(r.expected, ',', 1), '') end) then
      raise warning 'tender %: expected "%", hourly "%" (district %), nightly "%"', r.tender_id, r.expected, r.hourly, r.district_id, r.nightly;
      bad := bad + 1;
    end if;
  end loop;
  if bad > 0 or (select count(*) from public.result) <> 11 then raise exception '% case(s) failed', bad; end if;
end $$;
select count(*) as cases, 'hourly and nightly agree' as result from public.result;
SQL
