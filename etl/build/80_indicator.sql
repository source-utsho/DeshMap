-- Step 80: pub_next.indicator (docs/SPEC.md feature 7). Facts from published data, never findings;
-- thresholds come from etl.threshold (00_rules.sql), the only place they are set.
--   single_bidder      the award page says one bid was received (a missing count is not 1)
--   overdue            work.overdue (etl.work_overdue): due date passed, current status unfinished
--   far_from_estimate  contract value differs from the plan estimate by more than 20% of the estimate
--                      (not on unit-rate, framework, hire or labour contracts: etl.is_rate_or_hire;
--                      not on contracts of two or more tenders added up)
--   dominant_firm      one firm holds more than half of an office's contract value in a fiscal year,
--                      the office having signed at least 5 contracts that year; set on that firm's
--                      works for that office and year

\timing on
drop table if exists pub_next.indicator;
create table pub_next.indicator (
  work_id bigint not null,
  code text not null check (code in ('single_bidder', 'overdue', 'far_from_estimate', 'dominant_firm')),
  record_id text,            -- the record the numbers come from (the source link)
  detail jsonb not null,
  primary key (work_id, code)
);

insert into pub_next.indicator
select distinct on (r.work_id) r.work_id, 'single_bidder', r.record_id,
       jsonb_strip_nulls(jsonb_build_object('bids_received', r.n_bids,
         'documents_sold', (r.detail ->> 'tenders_sold')::int,
         -- e-GP's 0 on signed LTM contracts (2012-2020) is a placeholder, not a count: unknown
         -- (review round 3; src/lib/indicators bidsResponsiveKnown)
         'bids_responsive', nullif((r.detail ->> 'tenders_responsive')::int, 0),
         'threshold', etl.threshold('single_bidder_bids')))
  from pub_next.record r
 where r.kind = 'contract' and r.n_bids = etl.threshold('single_bidder_bids')
 order by r.work_id, r.signed_at desc;

-- due = the later of the planned completion and the end the eCMS line itself prints (an
-- extension); the status it rests on must be current (etl.status_unfinished_current)
insert into pub_next.indicator
select w.work_id, 'overdue', w.anchor_record_id,
       jsonb_strip_nulls(jsonb_build_object('planned_completion', w.planned_completion,
         'status_end', e.status_end,
         'due', greatest(w.planned_completion, e.status_end),
         'days_past', (now() at time zone 'Asia/Dhaka')::date - greatest(w.planned_completion, e.status_end),
         'status_source', e.source,
         'stage', w.stage))
  from pub_next.work w
  left join lateral (
    select max((r.detail #>> '{ecms,end}')::date) filter (where r.kind = 'contract' and r.status = 'Ongoing'
             and etl.status_unfinished_current((r.detail #>> '{ecms,end}')::date, (now() at time zone 'Asia/Dhaka')::date)) as status_end,
           case when bool_or(r.kind = 'contract' and r.status = 'Ongoing') then 'ecms'
                when bool_or(r.kind = 'local_work') then 'portal' end as source
      from pub_next.record r where r.work_id = w.work_id) e on true
 where w.overdue;

insert into pub_next.indicator
select w.work_id, 'far_from_estimate', w.anchor_record_id,
       jsonb_build_object('estimate_taka', w.estimate_taka, 'contract_taka', w.contract_taka,
         'difference_share', round((w.contract_taka - w.estimate_taka) / w.estimate_taka, 4),
         'threshold', etl.threshold('far_from_estimate_share'))
  from pub_next.work w
 where w.estimate_taka > 0 and w.contract_taka > 0
   and abs(w.contract_taka - w.estimate_taka) / w.estimate_taka > etl.threshold('far_from_estimate_share')
   -- not for a contract priced per unit, per month or per call-off (rate contracts, framework
   -- agreements, hire, outsourced labour, diet, linen washing): its value is a rate or one period,
   -- not the package total; nor for a contract below 2% of its estimate, which is such a rate
   -- whatever the title says (Tk 234 against Tk 16 lakh). Third independent check, 9 Dec 2026.
   and w.contract_taka >= etl.threshold('unit_rate_max_share') * w.estimate_taka
   -- never on a sum across tenders (review round 1, 9 Dec 2026): work.contract_taka adds up every
   -- contract of the work, and two contracts from two tenders against one plan line are the same
   -- package awarded twice, a yearly repeat or another site under a reused number - not one
   -- package that cost twice its estimate (C-451713: two furniture contracts of Tk 31 lakh each
   -- against a Tk 31.5 lakh plan read "98% more"). The contracts of one tender (its lots) may be
   -- added up.
   and (select count(distinct coalesce(r.tender_id::text, r.record_id)) from pub_next.record r
         where r.work_id = w.work_id and r.kind = 'contract') = 1
   and not exists (select 1 from pub_next.record r
                    where r.work_id = w.work_id and r.kind in ('plan', 'tender', 'contract')
                      and etl.is_rate_or_hire(concat_ws(' ', r.title_en, r.description, r.detail ->> 'package_name')));

insert into pub_next.indicator
with c as (
  select r.office_id, r.fiscal_year, r.firm_id, r.work_id, r.record_id, r.value_taka
    from pub_next.record r
   where r.kind = 'contract' and r.office_id is not null and r.fiscal_year is not null
     and r.firm_id is not null and r.value_taka > 0
), office_year as (
  select office_id, fiscal_year, count(*) as n_contracts, sum(value_taka) as taka
    from c group by 1, 2 having count(*) >= etl.threshold('dominant_firm_min_contracts')
), firm_year as (
  select c.office_id, c.fiscal_year, c.firm_id, count(*) as n_contracts, sum(c.value_taka) as taka
    from c group by 1, 2, 3
), dominant as (
  select f.*, o.n_contracts as office_contracts, o.taka as office_taka, f.taka / o.taka as share
    from firm_year f join office_year o using (office_id, fiscal_year)
   where f.taka / o.taka > etl.threshold('dominant_firm_share')
)
select distinct on (c.work_id) c.work_id, 'dominant_firm', c.record_id,
       jsonb_build_object('office_id', d.office_id, 'fiscal_year', d.fiscal_year, 'firm_id', d.firm_id,
         'firm_share', round(d.share, 4), 'firm_taka', d.taka, 'office_taka', d.office_taka,
         'firm_contracts', d.n_contracts, 'office_contracts', d.office_contracts,
         'threshold_share', etl.threshold('dominant_firm_share'),
         'threshold_contracts', etl.threshold('dominant_firm_min_contracts'))
  from c join dominant d using (office_id, fiscal_year, firm_id)
 order by c.work_id, d.share desc;

create index indicator_code on pub_next.indicator (code);
analyze pub_next.indicator;

\echo step 80 indicator
select code, count(*) as works from pub_next.indicator group by code order by code;
