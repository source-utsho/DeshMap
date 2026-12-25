-- Hourly: bring the live pub level with src for the tenders the hourly copy just brought in, in
-- place and in one transaction (docs/DATA.md §6). psql variable: since (timestamptz).
--   * tenders captured after :since, and tenders whose cancellation changed, get their record row
--     rebuilt by the same view as the nightly build (etl.v_tender_record);
--   * a new tender joins the work of its plan package (same rule, etl.v_tender_plan) or of its
--     contract; otherwise it starts a new work, placed in the upazila its title names ("Under
--     Upazila: Charghat", "Zajira Upazila"; the nightly build's title_upazila reading), or in the
--     district of the road division its title names when a road zone or circle buys it, or else
--     not placed until the nightly build reads the warehouse's places for it (its page says so);
--   * the tender fields and stage of every touched work are recomputed with etl.work_stage;
--   * works whose tender closed since the last run move from tender_open to tender_closed.
-- Everything else (places, firms, offices, statistics, indicators, search) waits for the nightly build.

\set ON_ERROR_STOP on
-- the day the warehouse began watching cancellations (etl.cancelled_on, 00_rules.sql)
select coalesce(min((cancelled_at at time zone 'Asia/Dhaka')::date), current_date) as first_seen
  from src.egp_tender_status \gset
begin;
set local lock_timeout = '30s';

create temp table chg on commit drop as
select tender_id from src.egp_tender_detail where captured_at > :'since'::timestamptz
union
select s.tender_id from src.egp_tender_status s join pub.record r on r.record_id = 'T-' || s.tender_id
 where (s.status = 'cancelled') <> (coalesce(r.status, '') = 'Cancelled');

create temp table tp on commit drop as
select * from etl.v_tender_plan where tender_id = any (array(select tender_id from chg));

create temp table nt on commit drop as
select * from etl.v_tender_record where tender_id = any (array(select tender_id from chg));

create temp table nt_work on commit drop as
select n.record_id, n.tender_id,
       coalesce(old.work_id, pp.work_id, cc.work_id, etl.stable_id(n.record_id)) as work_id
  from nt n
  left join pub.record old on old.record_id = n.record_id
  left join tp on tp.tender_id = n.tender_id
  left join pub.record pp on pp.record_id = 'P-' || tp.plan_id
  left join lateral (select work_id from pub.record c where c.kind = 'contract' and c.tender_id = n.tender_id limit 1) cc on true;

delete from pub.record r using nt where r.record_id = nt.record_id;
insert into pub.record (record_id, kind, source_key, tender_id, work_id, source_url, title_en, title_bn,
       description, ministry, organization, office_name, office_id, procurement_nature, procurement_method,
       funding_source, development_partner, project_code, project_name, package_no, value_taka, value_kind,
       fiscal_year, published_at, closes_at, opens_at, signed_at, planned_start, planned_completion,
       actual_end, status, firm_id, n_bids, official_name, official_designation, official_phone,
       official_email, office_address, detail, synced_at)
select n.record_id, n.kind, n.source_key, n.tender_id, w.work_id, n.source_url, n.title_en, n.title_bn,
       n.description, n.ministry, n.organization, n.office_name, etl.office_id(n.organization, n.office_name),
       n.procurement_nature, n.procurement_method, n.funding_source, n.development_partner, n.project_code,
       n.project_name, n.package_no, n.value_taka, n.value_kind, n.fiscal_year, n.published_at, n.closes_at,
       n.opens_at, n.signed_at, n.planned_start, n.planned_completion, n.actual_end, n.status, n.firm_id,
       n.n_bids, n.official_name, n.official_designation, n.official_phone, n.official_email,
       n.office_address, n.detail, n.synced_at
  from nt n join nt_work w using (record_id);

-- the same masking and office lookup as the nightly build (20_record.sql)
update pub.record set
       title_en = etl.mask_nid(title_en), description = etl.mask_nid(description),
       office_address = etl.mask_nid(office_address), official_name = etl.mask_nid(official_name),
       official_designation = etl.mask_nid(official_designation), official_phone = etl.mask_nid(official_phone),
       official_email = etl.mask_nid(official_email), project_name = etl.mask_nid(project_name),
       detail = etl.mask_nid_jsonb(detail)
 where record_id in (select record_id from nt)
   and etl.has_nid(concat_ws(' ', title_en, description, office_address, official_name, official_designation,
                             official_phone, official_email, project_name, detail::text));

select etl.fill_tender_office('pub.record', array(select record_id from nt)) as tenders_given_an_office;

-- new works: one tender, not placed yet (P6, listed under the buying office's district)
create temp table new_work on commit drop as
select w.work_id as new_work_id, n.*,
       etl.work_type(n.title_en, n.procurement_nature) as work_type,
       (select a.place_id from pub.place_alias a
         where a.alias_norm = public.dm_norm(s.district_canonical) and a.tier = 'district' limit 1) as office_district_id
  from nt_work w join nt n using (record_id)
  join src.egp_tender_status s on s.tender_id = n.tender_id
 where not exists (select 1 from pub.work x where x.work_id = w.work_id);

insert into pub.work (work_id, anchor_record_id, title_en, title_bn, headline_bn, headline_en, work_type, nature,
       stage, stage_at, overdue, status_published, value_taka, value_kind, estimate_taka, contract_taka,
       office_id, firm_id, ministry, fiscal_year, published_at, closes_at, signed_at, planned_completion,
       n_records, n_plans, n_tenders, n_contracts, best_precision, district_id, upazila_id, union_id,
       office_district_id, search, updated_at, site_kind)
select nw.new_work_id, nw.record_id, nw.title_en, null,
       etl.headline(nw.work_type, nw.procurement_nature, null, null, null, 0, 'bn'),
       etl.headline(nw.work_type, nw.procurement_nature, null, null, null, 0, 'en'),
       nw.work_type, nw.procurement_nature, 'planned', null, false, false, null, null, null, null,
(select r.office_id from pub.record r where r.record_id = nw.record_id), null, nw.ministry, nw.fiscal_year, nw.published_at,
       nw.closes_at, null, nw.planned_completion, 1, 0, 1, 0, 6, null, null, null, nw.office_district_id,
       to_tsvector('simple', coalesce(nw.title_en, '') || ' ' || coalesce(nw.package_no, '') || ' ' || nw.tender_id),
       nw.synced_at,
       -- purchase or site, by the night's rule (docs/LOCATE.md method 2; a new work is never drawn)
       case when (select enabled from app.loc_gate where method = 'purchase') then
         case when etl.is_purchase(nw.procurement_nature, nw.work_type, nw.title_en) then 'purchase' else 'site' end end
  from new_work nw;

insert into pub.work_place (work_id, seq, precision, place_id, district_id, upazila_id, union_id, geom, road_code,
       evidence, confidence, source, differs_from_office, office_district_id, record_id, stage, sort_date)
select nw.new_work_id, 1, 6, null, null, null, null, null, null, 'no_location_yet', null, 'warehouse', null,
       nw.office_district_id, nw.record_id, 'planned', null
  from new_work nw;

-- Review round 8: a new work whose title names its upazila as such is placed there now, by the
-- reading of the nightly build (35_sharpen.sql, bld.title_upazila): 65 open tenders of the hourly
-- copy stood as "Place not known" beside titles that say "Under Upazila: Charghat".
create temp table new_place on commit drop as
with cand as (
  select nw.new_work_id, nw.record_id, nw.office_district_id, ph.n, p.place_id, p.district_id
    from new_work nw
    cross join lateral etl.upazila_phrases(concat_ws(' ', nw.title_en, nw.description)) ph(n)
    join pub.place_alias a on a.alias_norm = ph.n and a.tier = 'upazila' and length(ph.n) >= 4
    join pub.place p on p.place_id = a.place_id and p.status = 'current'
   where ph.n not in ('sadar', 'upazila', 'upazilla', 'district', 'zilla', 'under')
     -- (in the district the title names, when it names one)
     and (p.district_id in (select a2.place_id from etl.district_phrases(concat_ws(' ', nw.title_en, nw.description)) dp(n)
                              join pub.place_alias a2 on a2.alias_norm = dp.n and a2.tier = 'district')
          or not exists (select 1 from etl.district_phrases(concat_ws(' ', nw.title_en, nw.description)) dp(n)
                           join pub.place_alias a2 on a2.alias_norm = dp.n and a2.tier = 'district'))
), named as (
  select c.* from cand c
   where (select count(distinct o.place_id) from cand o where o.new_work_id = c.new_work_id and o.n = c.n) = 1
      or (c.district_id = c.office_district_id
          and (select count(distinct o.place_id) from cand o where o.new_work_id = c.new_work_id and o.n = c.n and o.district_id = c.office_district_id) = 1)
)
select distinct n.new_work_id, n.record_id, n.office_district_id, n.place_id, n.district_id from named n
 where (select count(distinct o.place_id) from named o where o.new_work_id = n.new_work_id) <= 3;

delete from pub.work_place wp where wp.work_id in (select new_work_id from new_place);
insert into pub.work_place (work_id, seq, precision, place_id, district_id, upazila_id, union_id, geom, road_code,
       evidence, confidence, source, differs_from_office, office_district_id, record_id, stage, sort_date)
select np.new_work_id, row_number() over (partition by np.new_work_id order by np.place_id), 4, np.place_id, np.district_id,
       np.place_id, null, null, null, 'title_upazila', 'medium', 'title_text', np.district_id is distinct from np.office_district_id,
       np.office_district_id, np.record_id, 'planned', null
  from new_place np;
insert into pub.record_place (record_id, precision, place_id, source, evidence)
select np.record_id, 4, np.place_id, 'title_text', 'title_upazila' from new_place np;
update pub.work w
   set best_precision = 4,
       district_id = case when x.n = 1 then x.district_id end,
       upazila_id = case when x.n = 1 then x.place_id end,
       headline_bn = etl.headline(w.work_type, w.nature, 'upazila', x.name_bn, x.name_en, x.n - 1, 'bn'),
       headline_en = etl.headline(w.work_type, w.nature, 'upazila', x.name_bn, x.name_en, x.n - 1, 'en')
  from (select np.new_work_id, count(*) over (partition by np.new_work_id)::int as n,
               min(np.place_id) over (partition by np.new_work_id) as first_id,
               np.place_id, np.district_id, p.name_bn, p.name_en
          from new_place np join pub.place p using (place_id)) x
 where x.new_work_id = w.work_id and x.place_id = x.first_id;

-- The road division in the title of a road zone's or circle's tender ("under Natore Road Division")
-- gives the district, as at night (40_work_place.sql, evidence office_division_in_title; card PM2):
-- a new work not placed above stands there at once and does not move at the nightly build. The two
-- are held together by etl/build/test_tenders_division.sh. (Until the first nightly build after the
-- deploy installs the rule, the functions are not there and nothing is placed by it.)
create temp table new_division (new_work_id bigint, record_id text, office_district_id text, district_id text) on commit drop;
select to_regprocedure('etl.named_office_divisions(text,text[])') is not null
   and to_regprocedure('etl.office_area_kind(text,text)') is not null as has_division_rule \gset
\if :has_division_rule
insert into new_division
with name as (
  select a.alias_norm as name, min(a.place_id) as district_id from pub.place_alias a
   where a.tier = 'district' and length(a.alias_norm) >= 3 and coalesce(a.source, '') <> 'acronym'
   group by 1 having count(distinct a.place_id) = 1
), names as (select array_agg(name) as names from name)
select distinct nw.new_work_id, nw.record_id, nw.office_district_id, name.district_id
  from new_work nw
  join pub.record r on r.record_id = nw.record_id
  cross join names
  cross join lateral unnest(etl.named_office_divisions(r.title_en, names.names)) d(name)
  join name on name.name = d.name
 where r.organization ~* 'roads?\s*(&|and)\s*highways'
   and etl.office_area_kind(r.office_name, r.organization) in ('zone', 'circle')
   and nw.new_work_id not in (select new_work_id from new_place);
\endif

delete from pub.work_place wp where wp.work_id in (select new_work_id from new_division);
insert into pub.work_place (work_id, seq, precision, place_id, district_id, upazila_id, union_id, geom, road_code,
       evidence, confidence, source, differs_from_office, office_district_id, record_id, stage, sort_date)
select nd.new_work_id, row_number() over (partition by nd.new_work_id order by nd.district_id), 5, nd.district_id, nd.district_id,
       null, null, null, null, 'office_division_in_title', 'medium', 'warehouse', nd.district_id is distinct from nd.office_district_id,
       nd.office_district_id, nd.record_id, 'planned', null
  from new_division nd;
update pub.work w
   set best_precision = 5, district_id = x.district_id,   -- (the first of several, as 50_work.sql)
       headline_bn = etl.headline(w.work_type, w.nature, 'district', p.name_bn, p.name_en, x.n - 1, 'bn'),
       headline_en = etl.headline(w.work_type, w.nature, 'district', p.name_bn, p.name_en, x.n - 1, 'en')
  from (select new_work_id, count(*)::int as n, min(district_id) as district_id from new_division group by 1) x
  join pub.place p on p.place_id = x.district_id
 where x.new_work_id = w.work_id;

-- tender fields and stage of every touched work (stage computed by the same rule as at night)
create temp table touched on commit drop as
select distinct work_id from nt_work;

update pub.work w
   set n_records = x.n_records, n_tenders = x.n_tenders,
       published_at = x.published_at, closes_at = x.closes_at,
       anchor_record_id = case when w.n_contracts = 0 then x.latest_tender else w.anchor_record_id end,
       stage = case when w.n_contracts = 0 and w.stage in ('planned', 'tender_open', 'tender_closed', 'cancelled')
                    then etl.work_stage(0, 0, true, x.latest_status = 'Cancelled',
                                        x.closes_at at time zone 'Asia/Dhaka', now() at time zone 'Asia/Dhaka')
                    else w.stage end,
       -- a tender has now been seen for the plan (etl.plan_stale)
       plan_stale = w.plan_stale and x.n_tenders = 0,
       updated_at = greatest(w.updated_at, x.synced_at)
  from (select r.work_id, count(*) as n_records,
               count(*) filter (where r.kind = 'tender') as n_tenders,
               (array_agg(r.record_id order by r.published_at desc nulls last) filter (where r.kind = 'tender'))[1] as latest_tender,
               (array_agg(r.status order by r.published_at desc nulls last) filter (where r.kind = 'tender'))[1] as latest_status,
               (array_agg(r.published_at order by r.published_at desc nulls last) filter (where r.kind = 'tender'))[1] as published_at,
               (array_agg(r.closes_at order by r.published_at desc nulls last) filter (where r.kind = 'tender'))[1] as closes_at,
               max(r.synced_at) as synced_at
          from pub.record r where r.work_id in (select work_id from touched) group by r.work_id) x
 where x.work_id = w.work_id;

-- open tenders whose closing time has passed
insert into touched
select work_id from pub.work where stage = 'tender_open' and closes_at <= now()
except select work_id from touched;
update pub.work set stage = 'tender_closed'
 where stage = 'tender_open' and closes_at <= now();

update pub.work w
   set stage_at = case w.stage
         when 'tender_open' then (w.published_at at time zone 'Asia/Dhaka')::date
         when 'tender_closed' then (w.closes_at at time zone 'Asia/Dhaka')::date
         when 'cancelled' then case when w.n_contracts = 0 then etl.cancelled_on(
             (select (r.detail ->> 'cancelled_at')::timestamptz from pub.record r
               where r.work_id = w.work_id and r.kind = 'tender' order by r.published_at desc nulls last limit 1),
             w.closes_at, :'first_seen'::date) else w.stage_at end
         else w.stage_at end
 where w.work_id in (select work_id from touched);

update pub.work_place wp
   set stage = etl.feed_stage(w.stage, w.overdue, w.status_published, w.planned_completion, (now() at time zone 'Asia/Dhaka')::date),
       sort_date = case when w.stage = 'tender_open' then (w.closes_at at time zone 'Asia/Dhaka')::date
                        else coalesce(w.stage_at, w.signed_at, (w.closes_at at time zone 'Asia/Dhaka')::date,
                                      (w.published_at at time zone 'Asia/Dhaka')::date) end
  from pub.work w
 where w.work_id = wp.work_id and w.work_id in (select work_id from touched);

select (select count(*) from chg) as tenders_changed, (select count(*) from new_work) as new_works,
       (select count(distinct new_work_id) from new_place) as new_works_placed,
       (select count(distinct new_work_id) from new_division) as new_works_in_a_division,
       (select count(*) from touched) as works_updated,
       (select count(*) from pub.work where stage = 'tender_open') as works_tender_open;
commit;
