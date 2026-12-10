-- Step 60: pub_next.firm and pub_next.office.
--
-- Firm identity (docs/SOURCE.md "Firm identity"): the e-GP tenderer account (tenderer_id) where the
-- warehouse linked one, else the normalised name (contractor_key) - firm_id is then a hash of that
-- key. Accounts are never merged by name. tenderer_id 0 is a placeholder, treated as no account.
--
-- Debarment: the e-GP register (egp_debarments) is matched by name only, so a match is graded:
--   'name_and_district'  normalised names equal and the two addresses name the same district
--   'name_only'          names equal, nothing else agrees (only when that name belongs to one firm)
-- debarred = true only for a debarment in force today with a 'name_and_district' match, or a
-- 'name_only' match of a name no other firm carries. Everything matched is listed in debarment.

drop table if exists bld.contract_firm, bld.firm_debar, bld.district_word;
\timing on

create or replace function etl.firm_key(t text) returns text
language sql immutable parallel safe as $$
  select nullif(btrim(regexp_replace(regexp_replace(lower(coalesce(t, '')),
           '^\s*m\s*/\s*s\.?\s*|^\s*messers?\.?\s+|^\s*ms\.?\s+', ''), '[^a-z0-9]+', ' ', 'g')), '')
$$;

create table bld.contract_firm as
select r.record_id, r.work_id, r.firm_id, r.value_taka, r.signed_at, r.planned_completion, r.status,
       r.actual_end, nullif(fc.tenderer_id, 0) as tenderer_id, fc.contractor_key, fc.contractor,
       coalesce(nullif(btrim(r.detail ->> 'contractor_address'), ''), fc.contractor_location) as address,
       w.stage, w.overdue, r.fiscal_year, r.office_id
  from pub_next.record r
  join src.firm_contract fc on fc.contract_id = r.source_key
  join pub_next.work w using (work_id)
 where r.kind = 'contract';
create index on bld.contract_firm (firm_id);

-- district words, to compare a debarment address with a firm address
create table bld.district_word as
select distinct a.alias_norm as word, a.place_id as district_id
  from pub_next.place_alias a where a.tier = 'district' and a.alias_norm !~ ' ' and length(a.alias_norm) >= 4;

create or replace function pg_temp.districts_in(t text) returns text[] language sql stable as $$
  select array_agg(distinct d.district_id)
    from unnest(string_to_array(public.dm_norm(regexp_replace(coalesce(t, ''), '[^a-zA-Z]+', ' ', 'g')), ' ')) w
    join bld.district_word d on d.word = w $$;

drop table if exists pub_next.firm;
create table pub_next.firm as
with f as (
  select firm_id,
         max(tenderer_id) as tenderer_id,
         mode() within group (order by contractor_key) as name_key,
         mode() within group (order by contractor) as listed_name,
         (array_agg(address order by signed_at desc nulls last) filter (where address is not null))[1] as address,
         count(*) as n_contracts,
         sum(value_taka) as total_taka,
         min(signed_at) as first_signed, max(signed_at) as last_signed,
         count(*) filter (where status = 'Completed') as n_completed,
         count(*) filter (where stage = 'under_way') as n_ongoing,
         count(*) filter (where overdue) as n_overdue,
         -- finished by the planned completion date, where eCMS gives both dates
         count(*) filter (where status = 'Completed' and actual_end is not null and planned_completion is not null
                            and actual_end <= planned_completion) as n_on_time,
         count(*) filter (where status = 'Completed' and actual_end is not null and planned_completion is not null
                            and actual_end > planned_completion) as n_late,
         count(distinct office_id) as n_offices
    from bld.contract_firm group by firm_id
)
select f.firm_id, f.tenderer_id,
       etl.mask_nid(coalesce(cf.name, f.listed_name)) as name,
       f.name_key as name_norm, etl.mask_address(f.address) as address,
       f.n_contracts::int, f.total_taka, f.first_signed, f.last_signed,
       f.n_completed::int, f.n_ongoing::int, f.n_overdue::int, f.n_on_time::int, f.n_late::int, f.n_offices::int,
       false as debarred, null::jsonb as debarment, null::tsvector as search
  from f left join src.core_firm cf on cf.tenderer_id = f.tenderer_id;
alter table pub_next.firm add primary key (firm_id);
create index on pub_next.firm (name_norm);

-- debarment matches
create table bld.firm_debar as
with d as (
  select e.*, etl.firm_key(e.firm) as key, pg_temp.districts_in(e.address) as districts
    from src.egp_debarments e
), fk as (
  select f.firm_id, f.name_norm as key, pg_temp.districts_in(f.address) as districts,
         count(*) over (partition by f.name_norm) as firms_with_name
    from pub_next.firm f
   where f.name_norm in (select key from d)
)
select fk.firm_id, d.id as debarment_id, d.firm, d.address, d.debar_from, d.debar_to, d.debarred_by, d.reason,
       d.status_tab, fk.firms_with_name,
       case when fk.districts && d.districts then 'name_and_district' else 'name_only' end as match,
       d.debar_from <= current_date and d.debar_to >= current_date as in_force
  from d join fk on fk.key = d.key;

update pub_next.firm f
   set debarred = x.debarred, debarment = x.list
  from (select firm_id,
               bool_or(in_force and (match = 'name_and_district' or firms_with_name = 1)) as debarred,
               jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                 'firm_as_listed', firm, 'address_as_listed', address, 'from', debar_from, 'to', debar_to,
                 'debarred_by', debarred_by, 'reason', reason, 'register_tab', status_tab,
                 'in_force', in_force, 'match', match, 'firms_with_this_name', firms_with_name,
                 'source_url', 'https://www.eprocure.gov.bd/resources/common/DebarmentRpt.jsp'))
                 order by debar_from desc) as list
          from bld.firm_debar group by firm_id) x
 where x.firm_id = f.firm_id;

-- office ---------------------------------------------------------------------------------------
drop table if exists pub_next.office;
create table pub_next.office as
with r as (
  select r.office_id, r.office_name, r.organization, r.ministry, r.office_address, r.kind
    from pub_next.record r where r.office_id is not null
), named as (
  select office_id,
         mode() within group (order by office_name) as name,
         mode() within group (order by organization) as organization,
         mode() within group (order by ministry) as ministry,
         mode() within group (order by office_address) filter (where office_address is not null) as address
    from r group by office_id
), works as (
  select office_id, count(*) as n_works, sum(value_taka) as total_taka,
         sum(contract_taka) as contract_taka, sum(n_contracts) as n_contracts
    from pub_next.work where office_id is not null group by office_id
), district as (
  -- the district printed for the office on its records (warehouse office_district_area_id)
  select r.office_id, mode() within group (order by wp.office_district_id) as district_id
    from pub_next.record r join pub_next.work_place wp on wp.record_id = r.record_id
   where r.office_id is not null and wp.office_district_id is not null
   group by r.office_id
)
select n.office_id, n.name, n.ministry, n.organization, d.district_id, n.address,
       coalesce(w.n_works, 0)::int as n_works, w.total_taka, w.contract_taka, coalesce(w.n_contracts, 0)::int as n_contracts,
       null::tsvector as search
  from named n left join works w using (office_id) left join district d using (office_id);
alter table pub_next.office add primary key (office_id);

-- portal works and ADP projects have no warehouse office district: the union / upazila's district
update pub_next.office o set district_id = x.d
  from (select r.office_id, mode() within group (order by up.district_id) as d
          from pub_next.record r join pub_next.work_place wp using (work_id) join bld.place_up up on up.place_id = wp.place_id
         where r.kind = 'local_work' group by r.office_id) x
 where x.office_id = o.office_id and o.district_id is null;

-- A work whose records have no office district (a tender newer than the warehouse's nightly
-- work_location) takes its office's (review round 6: 1,021 works, 172 of them open tenders, were
-- in no place's feed, T-1391000 of an EED office in Dhaka among them). The office district lists
-- a work that is not placed (70_stats.sql n_unplaced_office, the place feed, the work page).
update pub_next.work w set office_district_id = o.district_id
  from pub_next.office o
 where o.office_id = w.office_id and w.office_district_id is null and o.district_id is not null;
update pub_next.work_place wp set office_district_id = w.office_district_id
  from pub_next.work w
 where w.work_id = wp.work_id and wp.office_district_id is null and w.office_district_id is not null and wp.precision = 6;

analyze pub_next.firm; analyze pub_next.office;

\echo step 60 firm and office
select count(*) as firms, count(tenderer_id) as with_account, sum(n_contracts) as contracts,
       count(*) filter (where debarment is not null) as with_debarment_match,
       count(*) filter (where debarred) as debarred_now from pub_next.firm;
select match, in_force, count(*) as matches, count(distinct firm_id) as firms, count(distinct debarment_id) as register_rows
  from bld.firm_debar group by 1, 2 order by 1, 2;
select count(*) as offices, count(district_id) as with_district, sum(n_works) as works from pub_next.office;
