-- Step 50: pub_next.work - one row per piece of work (docs/DATA.md §3), from its member records.
--   anchor      the most advanced record: the latest contract, else the latest tender, else the
--               plan package (portal works and projects are their own anchor)
--   title       the plan's description, else the tender's, else the contract's (cleaned)
--   stage       etl.work_stage over the members (00_rules.sql), today in Asia/Dhaka
--   overdue     etl.work_overdue: the later of the planned completion and the status source's own
--               end has passed, and a status source that is still current shows the work
--               unfinished (etl.status_unfinished_current)
--   value       contract value (sum of the work's contracts, exact award value) when there is a
--               contract, else the plan estimate, else the portal / ADP allocation
--   place       the first row of work_place (best precision); headline = type + that place
--   plan        a work can hold several plan lines that are versions of one package (10_links.sql,
--               plan versions); its estimate, planned dates and title come from the line it is
--               rooted at (the one with the tender or contract, else the latest revision)

drop table if exists bld.work_fact, bld.work_best, bld.work_office_district;
\timing on

-- the day the warehouse began watching cancellations (its back-fill day; etl.cancelled_on)
select coalesce(min((cancelled_at at time zone 'Asia/Dhaka')::date), current_date) as first_seen
  from src.egp_tender_status \gset
select (now() at time zone 'Asia/Dhaka')::date as today \gset
-- The day the stages were judged on, kept for build_info (step 90): a build that crosses midnight
-- wrote 25 Dec there while these stages were judged on 24 Dec, and the checks that compare the two
-- failed on every work due that day (refresh of 24-25 Dec 2026: 436 works).
drop table if exists bld.build_day;
create table bld.build_day as select :'today'::date as today;

create table bld.work_fact as
select r.work_id,
       count(*) as n_records,
       count(*) filter (where r.kind = 'plan') as n_plans,
       count(*) filter (where r.kind = 'tender') as n_tenders,
       count(*) filter (where r.kind = 'contract') as n_contracts,
       count(*) filter (where r.kind = 'contract' and r.status = 'Completed') as n_completed_contracts,
       -- a status source that still says something about today: 'Completed', or an 'Ongoing'
       -- whose own end is recent (etl.status_unfinished_current; eCMS status is never updated)
       bool_or(r.kind = 'contract' and (r.detail ? 'ecms' or r.detail ? 'experience_certificate')
               and (r.status = 'Completed'
                    or etl.status_unfinished_current((r.detail #>> '{ecms,end}')::date, :'today'::date))) as contract_status_published,
       -- the unfinished contracts whose status is still current: only they can make a work late
       -- (a completed contract beside a stale 'Ongoing' one proves nothing about the other)
       bool_or(r.kind = 'contract' and r.status = 'Ongoing'
               and etl.status_unfinished_current((r.detail #>> '{ecms,end}')::date, :'today'::date)) as contract_unfinished_current,
       max((r.detail #>> '{ecms,end}')::date) filter (where r.kind = 'contract' and r.status = 'Ongoing'
               and etl.status_unfinished_current((r.detail #>> '{ecms,end}')::date, :'today'::date)) as status_end,
       -- the record to show first (round 2, R1: by etl.kind_rank, so a work keeps the address it had
       -- before the other sources joined it: contract, tender, plan, portal line, project, …)
       (array_agg(r.record_id order by etl.kind_rank(r.kind),
                  coalesce(r.signed_at::timestamptz, r.published_at) desc nulls last, r.record_id desc))[1] as anchor_record_id,
       (array_agg(r.title_en order by case r.kind when 'plan' then 1 when 'tender' then 2 when 'contract' then 3 else 3 + etl.kind_rank(r.kind) end,
                  r.work_id = etl.stable_id(r.record_id) desc, r.record_id)
          filter (where r.title_en is not null))[1] as title_en,
       (array_agg(r.title_bn order by r.record_id) filter (where r.title_bn is not null))[1] as title_bn,
       (array_agg(r.procurement_nature order by case r.kind when 'plan' then 1 when 'tender' then 2 else 3 end)
          filter (where r.procurement_nature is not null))[1] as nature,
       -- latest tender notice
       (array_agg(r.status order by r.published_at desc nulls last) filter (where r.kind = 'tender'))[1] as tender_status,
       (array_agg(r.closes_at order by r.published_at desc nulls last) filter (where r.kind = 'tender'))[1] as closes_at,
       (array_agg(r.published_at order by r.published_at desc nulls last) filter (where r.kind = 'tender'))[1] as published_at,
       (array_agg(etl.cancelled_on((r.detail ->> 'cancelled_at')::timestamptz, r.closes_at, :'first_seen'::date)
                  order by r.published_at desc nulls last) filter (where r.kind = 'tender'))[1] as cancelled_on,
       min(r.signed_at) filter (where r.kind = 'contract') as signed_at,
       max(r.actual_end) filter (where r.kind = 'contract') as contract_end,
       max((r.detail #>> '{experience_certificate,issued_on}')::date) as certificate_on,
       sum(r.value_taka) filter (where r.kind = 'contract') as contract_taka,
       (array_agg(r.value_taka order by r.value_taka is null, r.work_id = etl.stable_id(r.record_id) desc, r.record_id) filter (where r.kind = 'plan'))[1] as estimate_taka,
       max(r.value_taka) filter (where r.kind in ('local_work', 'project')) as allocation_taka,
       max(r.planned_completion) filter (where r.kind = 'contract') as contract_completion,
       max(r.planned_completion) filter (where r.kind = 'tender') as tender_completion,
       (array_agg(r.planned_completion order by r.planned_completion is null, r.work_id = etl.stable_id(r.record_id) desc, r.record_id) filter (where r.kind = 'plan'))[1] as plan_completion,
       max(r.planned_completion) filter (where r.kind in ('local_work', 'project')) as other_completion,
       max(r.planned_start) filter (where r.kind in ('local_work', 'project')) as other_start,
       max(r.actual_end) filter (where r.kind = 'local_work') as local_done_on,
       bool_or(r.kind = 'local_work' and r.status = 'বাস্তবায়িত') as local_done,
       bool_or(r.kind = 'local_work' and r.status = 'বাস্তবায়নাধীন') as local_ongoing,
       bool_or(r.kind = 'local_work' and r.status = 'বাস্তবায়নাধীন'
               and etl.status_unfinished_current(r.planned_completion, :'today'::date)) as local_ongoing_current,
       bool_or(r.kind = 'project') as is_project,
       bool_or(r.kind = 'local_work') as is_council,
       -- round 2, R1 (12_sources.sql; etl.kind_family): an award published outside e-GP counts as a
       -- signed contract only when the work has no e-GP contract (its value is then the work's, the
       -- largest when several records repeat one award); a project list's own status; an approval
       -- or allocation order is the work's plan
       count(*) filter (where etl.kind_family(r.kind) = 'award') as n_ext_awards,
       max(r.value_taka) filter (where etl.kind_family(r.kind) = 'award') as ext_award_taka,
       min(coalesce(r.signed_at, (r.published_at at time zone 'Asia/Dhaka')::date)) filter (where etl.kind_family(r.kind) = 'award') as ext_signed_on,
       -- the signing day an outside award prints (World Bank contracts, BPPA reports, IsDB / AIIB
       -- notices): the work's signed_at when e-GP has no contract (independent check of R1: 5,806
       -- World Bank contract works had none, and lists sorted by signing left them out)
       min(r.signed_at) filter (where etl.kind_family(r.kind) = 'award') as ext_signed_at,
       max(r.planned_completion) filter (where etl.kind_family(r.kind) in ('award', 'project', 'order') and r.kind <> 'project') as ext_completion,
       min(r.planned_start) filter (where r.kind in ('adp_project', 'aid_project', 'agency_project')) as ext_start,
       bool_or((r.kind = 'aid_project' and r.status = 'Completed') or (r.kind = 'agency_project' and r.status = 'completed')) as ext_done,
       bool_or(r.kind = 'adp_project'
               or (r.kind = 'aid_project' and coalesce(r.status, '') <> 'Completed')
               or (r.kind = 'agency_project' and coalesce(r.status, '') not in ('completed', 'proposed'))) as ext_ongoing,
       min((r.published_at at time zone 'Asia/Dhaka')::date) filter (where etl.kind_family(r.kind) = 'order') as ext_planned_on,
       count(*) filter (where etl.kind_family(r.kind) = 'order') as n_ext_orders,
       max(r.value_taka) filter (where r.kind = 'adp_project') as adp_allocation_taka,
       max(r.value_taka) filter (where r.kind = 'ecnec_approval') as ext_estimate_taka,
       (array_agg(r.firm_id order by r.value_taka desc nulls last) filter (where r.kind = 'contract'))[1] as firm_id,
       (array_agg(r.office_id order by case r.kind when 'plan' then 1 when 'contract' then 2 else 3 end)
          filter (where r.office_id is not null))[1] as office_id,
       (array_agg(r.ministry order by case r.kind when 'plan' then 1 when 'tender' then 2 else 3 end)
          filter (where r.ministry is not null))[1] as ministry,
       (array_agg(r.fiscal_year order by case r.kind when 'plan' then 1 when 'contract' then 2 when 'tender' then 3 else 4 end)
          filter (where r.fiscal_year is not null))[1] as fiscal_year,
       (array_agg((r.detail ->> 'planned_advertisement')::date order by r.work_id = etl.stable_id(r.record_id) desc, r.record_id)
          filter (where r.kind = 'plan'))[1] as plan_advertisement,
       max(r.synced_at) as updated_at,
       string_agg(distinct coalesce(r.package_no, '') || ' ' || coalesce(r.tender_id::text, ''), ' ') as search_keys
  from pub_next.record r
 group by r.work_id;
alter table bld.work_fact add primary key (work_id);

-- the best place of each work, and how many other places it has at that precision
-- 67 unions and some pourashavas have no Bangla name in any source (place.name_bn is Latin):
-- the Bangla headline then names the nearest larger place that has one.
-- A pin in a town that has no outline of its own lies in a rural union's outline (geoBoundaries
-- ADM4): a mosque "under Bogura Pourashava" was headlined "in Shabgram union" (review round 4:
-- 568 P1 works whose title names a pourashava or municipality and not the union). Such a
-- headline names the upazila; the pin and its union stay.
drop table if exists bld.work_pin_town;
create table bld.work_pin_town as
select wp.work_id
  from bld.work_place wp
  join pub_next.place u on u.place_id = wp.place_id and u.tier = 'union'
  join bld.work_fact f using (work_id)
 where wp.seq = 1 and wp.precision = 1 and wp.upazila_id is not null
   and concat_ws(' ', f.title_en, f.title_bn) ~* '(pourashava|pourasava|paurashava|paurasava|pourosova|pourashova|pouroshava|municipality|পৌরসভা)'
   and not exists (select 1 from pub_next.place_alias a
                    where a.place_id = u.place_id and coalesce(a.source, '') <> 'acronym' and length(a.alias_norm) >= 4
                      and ' ' || public.dm_norm(concat_ws(' ', f.title_en, f.title_bn)) || ' ' like '% ' || a.alias_norm || ' %');
alter table bld.work_pin_town add primary key (work_id);

-- A pin that lies in another union of its upazila than the one its title names (review round 5:
-- C-2699433, "Koripara Eid-Ghah under Mokamtola Union … [Latitude:25.056593 Longitude:89.350461]",
-- lies inside Deuli's outline, and was headlined "in Deuli union"): either the typed coordinate
-- or the union outline is off, and DeshMap cannot know which. The pin and its union stay; the
-- headline names the upazila, and the work page says which union the record names
-- (work_place.named_place_id). A union is named when a title word before "union"/"UP" is the last
-- word of one of the sibling's names as spellings vary (etl.same_name_word: Mokamtola / Mokamtala,
-- Shajadapur / Shahjadapur, Lowrence / Lawrence; review round 6: the first five letters alone
-- missed about 330), and no name of the pin's own union is in the title that way or in full.
-- The sibling whose name is closest wins.
drop table if exists bld.work_pin_named;
create table bld.work_pin_named as
with t as (
  select wp.work_id, wp.place_id as pin_union, wp.upazila_id,
         public.dm_norm(concat_ws(' ', f.title_en, f.title_bn)) as nt
    from bld.work_place wp
    join pub_next.place u on u.place_id = wp.place_id and u.tier = 'union'
    join bld.work_fact f using (work_id)
   where wp.seq = 1 and wp.precision = 1 and wp.upazila_id is not null
     and not exists (select 1 from bld.work_pin_town x where x.work_id = wp.work_id)
)
select t.*, m[1] as w
  from t, regexp_matches(t.nt, '(\S{4,})\s+(?:union|up|ইউনিয়ন|ইউপি)(?:\s|$)', 'g') m
 where m[1] !~ '^(south|north|east|west|uttar|dakshin|dakhin|purba|paschim|poschim|char|sadar|under|middle|madhya)$';
create index on bld.work_pin_named (work_id);
analyze bld.work_pin_named;
-- the last word of each union's names
drop table if exists bld.union_key;
create table bld.union_key as
select distinct a.place_id, p.parent_id as upazila_id, regexp_replace(a.alias_norm, '^.*\s', '') as lw
  from pub_next.place_alias a join pub_next.place p on p.place_id = a.place_id and p.tier = 'union' and p.status = 'current'
 where coalesce(a.source, '') <> 'acronym';
create index on bld.union_key (upazila_id);
create index on bld.union_key (place_id);
drop table if exists bld.work_pin_sibling;
create table bld.work_pin_sibling as
select distinct on (n.work_id) n.work_id, s.place_id as named_id
  from bld.work_pin_named n
  join bld.union_key s on s.upazila_id = n.upazila_id and s.place_id <> n.pin_union and etl.same_name_word(s.lw, n.w)
 where not exists (select 1 from bld.work_pin_named n2 join bld.union_key o on o.place_id = n2.pin_union and etl.same_name_word(o.lw, n2.w)
                    where n2.work_id = n.work_id)
   -- (a name the pin's union shares with its upazila, "Rampal", names the upazila: review round 6)
   and not exists (select 1 from pub_next.place_alias ua
                    where ua.place_id = n.pin_union and coalesce(ua.source, '') <> 'acronym' and length(ua.alias_norm) >= 4
                      and ' ' || n.nt || ' ' like '% ' || ua.alias_norm || ' %'
                      and not exists (select 1 from pub_next.place_alias up where up.place_id = n.upazila_id and up.alias_norm = ua.alias_norm))
 order by n.work_id, public.similarity(s.lw, n.w) desc, s.place_id;
alter table bld.work_pin_sibling add primary key (work_id);

create table bld.work_best as
select wp.work_id, wp.precision, coalesce(hp.place_id, wp.place_id) as place_id, wp.district_id, wp.upazila_id, wp.union_id,
       p.tier, p.name_bn, p.name_en,
       -- the other places at the same precision (the subquery already leaves this place out:
       -- the "- 1" it once had made "X and 1 other upazila" read "in X" on 29,281 works; third
       -- independent check, 9 Dec 2026). Distinct places: two pins in one union are one union.
       -- (for a town pin headlined by its upazila, the other upazilas)
       -- Places of other precisions count too, and the headline then says "places" (review
       -- round 6: Tk 4.9 crore of gunny bags for depots in three districts read "Government
       -- purchase in Chandaikona union"; 1,213 works of mixed precision named one place only).
       -- A coarser place that only repeats a finer one's ancestor is already gone (40_work_place.sql).
       n.n_all as n_more,
       case when n.n_all > n.n_same then 'place' else p.tier end as more_tier,
       bn.tier as bn_tier, bn.name_bn as bn_name, bn.same as bn_same
  from bld.work_place wp
  left join (select t.work_id, w1.upazila_id as place_id
               from (select work_id from bld.work_pin_town union select work_id from bld.work_pin_sibling) t
               join bld.work_place w1 on w1.work_id = t.work_id and w1.seq = 1) hp on hp.work_id = wp.work_id
  left join pub_next.place p on p.place_id = coalesce(hp.place_id, wp.place_id)
  cross join lateral (
    select case when hp.work_id is null
                then count(distinct o.place_id) filter (where o.precision = wp.precision and o.place_id is distinct from wp.place_id)
                else count(distinct o.upazila_id) filter (where o.precision = wp.precision and o.upazila_id is distinct from wp.upazila_id) end as n_same,
           case when hp.work_id is null
                then count(distinct o.place_id) filter (where o.precision < 6 and o.place_id is distinct from wp.place_id)
                else count(distinct coalesce(o.upazila_id, o.place_id))
                       filter (where o.precision < 6 and coalesce(o.upazila_id, o.place_id) is distinct from wp.upazila_id) end as n_all
      from bld.work_place o where o.work_id = wp.work_id) n
  left join lateral (
    select c.tier, c.name_bn, c.place_id = coalesce(hp.place_id, wp.place_id) as same
      from pub_next.place c
     where c.place_id in (coalesce(hp.place_id, wp.place_id), wp.upazila_id, wp.district_id) and c.name_bn ~ '[ঀ-৿]' and c.name_bn !~ '[A-Za-z]'
     order by case c.place_id when coalesce(hp.place_id, wp.place_id) then 1 when wp.upazila_id then 2 else 3 end
     limit 1) bn on true
 where wp.seq = 1;
alter table bld.work_best add primary key (work_id);

-- office district: the district printed for the buying office on the work's records
create table bld.work_office_district as
select work_id, mode() within group (order by office_district_id) as office_district_id
  from bld.work_place where office_district_id is not null group by work_id;
alter table bld.work_office_district add primary key (work_id);

-- The classifier is the slow part (about 200 µs a title): more workers for this statement only.
-- (Not for the whole build: parallel hash joins of the big steps would outgrow the container's
-- 1 GB of shared memory.)
set max_parallel_workers_per_gather = 4;
set parallel_setup_cost = 10;
drop table if exists pub_next.work;
create table pub_next.work as
with f as (
  select f.*,
         etl.work_stage((f.n_contracts + case when f.n_contracts = 0 then f.n_ext_awards else 0 end)::int,
                        case when f.n_contracts > 0 then f.n_completed_contracts::int
                             when f.local_done or (f.ext_done and f.n_ext_awards = 0) then 1 else 0 end,
                        f.n_tenders > 0, f.tender_status = 'Cancelled',
                        f.closes_at at time zone 'Asia/Dhaka', now() at time zone 'Asia/Dhaka',
                        f.local_ongoing or f.is_project or f.ext_ongoing,
                        f.tender_status = 'Contract Terminated') as stage,
         coalesce(f.contract_completion, f.tender_completion, f.plan_completion, f.other_completion, f.ext_completion) as planned_completion,
         -- A work of several contracts takes its status from its unfinished contracts: a completed
         -- contract beside one with no status (or a stale one) says nothing about the other, so it is
         -- not "status published" (review round 2: 44 works read "the official status says the work
         -- is ongoing"). Published = every contract completed, or an unfinished one with a current
         -- 'Ongoing'.
         (coalesce(f.contract_status_published, false)
            and (f.n_contracts <= 1 or f.n_completed_contracts = f.n_contracts or coalesce(f.contract_unfinished_current, false)))
           or coalesce(f.local_ongoing_current, false) as status_published,
         coalesce(f.contract_unfinished_current, false) or coalesce(f.local_ongoing_current, false) as unfinished_current,
         etl.work_type(coalesce(f.title_en, f.title_bn), f.nature) as work_type
    from bld.work_fact f
  -- (offset 0 keeps the planner from copying the classifier into every place below that reads
  -- work_type: without it etl.work_type ran six times a row, measured with EXPLAIN VERBOSE on
  -- 10 Dec 2026; with it, once, still in the parallel workers)
  offset 0
)
select f.work_id, f.anchor_record_id, f.title_en, f.title_bn,
       etl.headline(f.work_type, f.nature, case when b.bn_same then b.more_tier else b.bn_tier end, b.bn_name, b.name_en, case when b.bn_same then b.n_more::int else 0 end, 'bn') as headline_bn,
       etl.headline(f.work_type, f.nature, b.more_tier, b.name_bn, b.name_en, b.n_more::int, 'en') as headline_en,
       f.work_type, f.nature, f.stage,
       case f.stage
         when 'planned' then coalesce(f.plan_advertisement, f.other_start, f.ext_planned_on)
         when 'tender_open' then (f.published_at at time zone 'Asia/Dhaka')::date
         when 'tender_closed' then (f.closes_at at time zone 'Asia/Dhaka')::date
         when 'under_way' then coalesce(f.signed_at, f.other_start, f.ext_signed_on, f.ext_start)
         when 'completed' then coalesce(f.contract_end, f.certificate_on, f.local_done_on, f.signed_at)
         -- the day of the cancellation when it is known (etl.cancelled_on); a terminated
         -- contract: not published
         when 'cancelled' then case when f.n_contracts = 0 then f.cancelled_on end
       end as stage_at,
       etl.work_overdue(f.stage, greatest(f.planned_completion, f.status_end), f.unfinished_current, :'today'::date) as overdue,
       f.status_published,
       -- the latest end a current 'Ongoing' gives (an extension when later than planned_completion):
       -- cards, search and the API say the same due date as the work page (review round 2: 491 works)
       f.status_end,
       -- a plan line years old with no tender or contract seen: the app says "planned (no tender
       -- seen)" (etl.plan_stale; third independent check, 9 Dec 2026)
       -- a council's line years old, or past its own end, with no status: "no later news"
       -- (etl.council_plan_stale; review round 2)
       etl.plan_stale(f.stage, f.n_plans::int, f.n_tenders::int, f.n_contracts::int, f.fiscal_year, :'today'::date)
         or etl.council_plan_stale(f.stage, f.is_council and f.n_plans = 0 and f.n_tenders = 0 and f.n_contracts = 0,
                                   f.fiscal_year, coalesce(f.contract_completion, f.tender_completion, f.plan_completion, f.other_completion),
                                   :'today'::date)
         -- (an approval or allocation order years old with nothing after it: "no later news", as a
         -- council's line; round 2, R1)
         or etl.council_plan_stale(f.stage, f.n_ext_orders > 0 and f.n_plans = 0 and f.n_tenders = 0 and f.n_contracts = 0
                                            and not f.is_council and not f.is_project,
                                   f.fiscal_year, f.ext_completion, :'today'::date) as plan_stale,
       -- an award outside e-GP is the value of a work with no e-GP contract; an ADP project's value
       -- is its latest allocation (the books') before the older gov_projects figure; an approval's
       -- cost only when nothing else gives one
       coalesce(f.contract_taka, f.estimate_taka, case when f.n_contracts = 0 then f.ext_award_taka end,
                f.adp_allocation_taka, f.allocation_taka, f.ext_estimate_taka) as value_taka,
       case when f.contract_taka is not null then 'contract' when f.estimate_taka is not null then 'estimate'
            when f.n_contracts = 0 and f.ext_award_taka is not null then 'contract'
            when coalesce(f.adp_allocation_taka, f.allocation_taka) is not null then 'allocation'
            when f.ext_estimate_taka is not null then 'estimate' end as value_kind,
       f.estimate_taka, coalesce(f.contract_taka, case when f.n_contracts = 0 then f.ext_award_taka end) as contract_taka,
       f.office_id, f.firm_id, f.ministry, f.fiscal_year,
       f.published_at, f.closes_at, coalesce(f.signed_at, case when f.n_contracts = 0 then f.ext_signed_at end) as signed_at,
       f.planned_completion,
       f.n_records::int, f.n_plans::int, f.n_tenders::int, f.n_contracts::int,
       coalesce(b.precision, 6)::smallint as best_precision,
       b.district_id, b.upazila_id, b.union_id,
       od.office_district_id,
       to_tsvector('simple', coalesce(f.title_en, '') || ' ' || coalesce(f.title_bn, '') || ' ' ||
         coalesce(etl.headline(f.work_type, f.nature, b.more_tier, b.name_bn, b.name_en, b.n_more::int, 'en'), '') || ' ' ||
         coalesce(etl.headline(f.work_type, f.nature, case when b.bn_same then b.more_tier else b.bn_tier end, b.bn_name, b.name_en, case when b.bn_same then b.n_more::int else 0 end, 'bn'), '') || ' ' ||
         coalesce(f.search_keys, '')) as search,
       f.updated_at,
       -- docs/LOCATE.md method 2: 'purchase' (goods or services with no building site of their own:
       -- the page says who bought it and where the office is; no pin is ever drawn from the office)
       -- or 'site'; null while the gate is off, and for a tender the hourly update adds. A work
       -- drawn as a pin or a line is a site whatever its type says: its record gives the
       -- coordinates or names the road (independent check of L1: P-595630, a mosque's improvement
       -- typed as office supplies, showed a pin and "This is a purchase; it has no building site")
       case when (select enabled from app.loc_gate where method = 'purchase') then
         case when etl.is_purchase(f.nature, f.work_type, coalesce(f.title_en, f.title_bn)) and coalesce(b.precision, 6) > 2
              then 'purchase' else 'site' end
       end as site_kind
  from f left join bld.work_best b using (work_id)
  left join bld.work_office_district od using (work_id);
alter table pub_next.work add primary key (work_id);
-- the hourly update inserts new works without naming it
alter table pub_next.work alter column plan_stale set default false, alter column plan_stale set not null;
reset max_parallel_workers_per_gather;
reset parallel_setup_cost;

-- the places, with the work's stage and date for the feed indexes: overdue and "completion not
-- published" are shown as stages of their own (etl.feed_stage, 00_rules.sql)
drop table if exists pub_next.work_place;
create table pub_next.work_place as
select wp.work_id, wp.seq, wp.precision, wp.place_id, wp.district_id, wp.upazila_id, wp.union_id, wp.geom,
       wp.road_code, wp.evidence, wp.confidence, wp.source, wp.differs_from_office, wp.office_district_id,
       wp.record_id,
       -- round 2, the location engine (docs/LOCATE.md "What is stored and shown")
       wp.method, wp.feature_id, wp.licence, wp.role, wp.stretch_m, wp.how, wp.corroborated_by,
       -- the union the title names when the pin lies in another (bld.work_pin_sibling)
       -- (only within about 2 km, the outline mismatch the sentence is for: a pin farther from the
       -- named sibling that is still drawn passed 30_place.sql's own test of the name - "Chatricol
       -- Union" pinned in Chaitrakul is not Chatra 14 km away. The headline still names the
       -- upazila. Independent check of the stage-1 fixes, 11 Dec 2026)
       case when wp.seq = 1 and exists (select 1 from pub_next.place sp where sp.place_id = ps.named_id and sp.geom is not null
                                          and st_dwithin(wp.geom, sp.geom, 0.02)) then ps.named_id end as named_place_id,
       etl.feed_stage(w.stage, w.overdue, w.status_published, w.planned_completion, :'today'::date,
                      etl.undated_unpublished(w.anchor_record_id)) as stage,
       -- the date a feed sorts by: closing day for open tenders (soonest first), else when the work
       -- reached its stage (newest first)
       case when w.stage = 'tender_open' then (w.closes_at at time zone 'Asia/Dhaka')::date
            else coalesce(w.stage_at, w.signed_at, (w.closes_at at time zone 'Asia/Dhaka')::date,
                          (w.published_at at time zone 'Asia/Dhaka')::date) end as sort_date
  from bld.work_place wp join pub_next.work w using (work_id)
  left join bld.work_pin_sibling ps using (work_id);
alter table pub_next.work_place add primary key (work_id, seq);
analyze pub_next.work_place;

analyze pub_next.work;

-- Method 7's items (step 36 wrote them before the stages were known): the readers are asked only
-- about current works, in etl.loc_priority's order, and an item is addressed by its work's anchor.
-- An item that readers already answered stays whatever the stage, so that the decision behind a
-- placement of step 37 stays checkable (reconcile.ts "agent pins without two agreeing readers").
select to_regclass('pub_next.loc_candidate') is not null as have_loc_items,
       to_regclass('app.loc_answer') is not null as have_loc_answers \gset
\if :have_loc_items
with w as (
  select w.work_id, w.anchor_record_id,
         etl.loc_priority(w.stage, row_number() over (partition by w.stage order by w.value_taka desc nulls last, w.work_id)) as priority
    from pub_next.work w
)
update pub_next.loc_candidate c set work_id = w.anchor_record_id, priority = coalesce(w.priority, 9000000)
  from pub_next.record r join w using (work_id)
 where r.record_id = c.record_id;
\if :have_loc_answers
delete from pub_next.loc_candidate c
 where c.priority >= 9000000 and not exists (select 1 from app.loc_answer a where a.record_id = c.record_id and a.task = c.task);
\else
delete from pub_next.loc_candidate c where c.priority >= 9000000;
\endif
\echo step 50: method 7 items of current works, by stage
select task, priority / 1000000 as stage_band, count(*) as items, count(distinct record_id) as works
  from pub_next.loc_candidate group by 1, 2 order by 1, 2;
\endif

\echo step 50 work
select stage, count(*) as works, count(*) filter (where overdue) as overdue, count(*) filter (where plan_stale) as plan_stale,
       count(*) filter (where etl.feed_stage(stage, overdue, status_published, planned_completion, :'today'::date, etl.undated_unpublished(anchor_record_id)) = 'completion_unpublished') as completion_unpublished,
       round(sum(value_taka) / 1e7) as crore_taka from pub_next.work group by stage order by stage;
select site_kind, count(*) as works,
       count(*) filter (where stage in ('tender_open', 'tender_closed', 'under_way')) as open_or_under_way
  from pub_next.work group by 1 order by 1;
select case when n_plans > 0 then 'plan' else '' end || case when n_tenders > 0 then '+tender' else '' end
       || case when n_contracts > 0 then '+contract' else '' end as members,
       count(*) as works, count(*) filter (where n_tenders > 1) as several_tenders,
       count(*) filter (where n_contracts > 1) as several_contracts
  from pub_next.work group by 1 order by 2 desc;
