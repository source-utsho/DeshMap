-- Step 70: pub_next.place_stat and pub_next.place_summary.
--
-- A work counts in every place it has a row for and in every ancestor of those places, once per
-- place: a work in two upazilas of one district counts once in each upazila and once in the
-- district. Its whole value counts in each place (values are never split between places, so
-- sibling places do not add up to the parent). Works with no place (P6) count only in the national
-- row and, separately, as n_unplaced_office in their buying office's district.

drop table if exists bld.place_anc, bld.work_in_place;
\timing on

-- ancestors through current places: a union of a reclassified Dhaka thana counts in the city
-- corporation that replaced the thana (bld.place_cur, 30_place.sql)
create table bld.place_anc as
with recursive up as (
  select place_id, place_id as anc_id, 0 as depth from pub_next.place
  union all
  select up.place_id, pc.cur_id, up.depth + 1
    from up join pub_next.place p on p.place_id = up.anc_id
    join bld.place_cur pc on pc.place_id = p.parent_id
   where p.parent_id is not null and up.depth < 8
)
select place_id, anc_id from up;
create index on bld.place_anc (place_id);

create table bld.work_in_place as
select distinct a.anc_id as place_id, wp.work_id
  from pub_next.work_place wp join bld.place_anc a on a.place_id = wp.place_id
 where wp.place_id is not null
union
select 'BD', work_id from pub_next.work;
create index on bld.work_in_place (place_id);

drop table if exists pub_next.place_stat;
create table pub_next.place_stat as
select wip.place_id, coalesce(w.fiscal_year, 'unknown') as fiscal_year, w.stage, w.work_type,
       count(*)::int as n, count(*) filter (where w.overdue)::int as n_overdue,
       -- under way, past the planned completion, and no current status published (etl.feed_stage)
       count(*) filter (where etl.feed_stage(w.stage, w.overdue, w.status_published, w.planned_completion,
                                             (now() at time zone 'Asia/Dhaka')::date,
                                             etl.undated_unpublished(w.anchor_record_id)) = 'completion_unpublished')::int as n_completion_unpublished,
       -- planned on paper, but years old with no tender (or no later news from the council):
       -- the place page says so beside "Planned" (work.plan_stale; review round 2)
       count(*) filter (where w.stage = 'planned' and w.plan_stale)::int as n_plan_stale,
       -- A development-programme (ADP) project's allocation is not added: the same project's plan
       -- packages and contracts are works of their own and already count, and ADP rows exist for one
       -- fiscal year only (review round 3: they made FY 2025-26 Tk 3.7 lakh crore against 1.0-1.3 in
       -- other years). The project still counts as a work; its card shows its allocation.
       -- Round 2, R1: the same for an ADP project of the books (A-) and an ECNEC approval's whole
       -- project cost (E-); an award published outside e-GP is a contract and counts.
       coalesce(sum(w.value_taka) filter (where not (w.anchor_record_id ~ '^(G|A)-' and w.value_kind = 'allocation')
                                            and w.anchor_record_id !~ '^E-'), 0) as taka
  from bld.work_in_place wip join pub_next.work w using (work_id)
 group by 1, 2, 3, 4;
alter table pub_next.place_stat add primary key (place_id, fiscal_year, stage, work_type);

drop table if exists pub_next.place_summary;
create table pub_next.place_summary as
with fy as (
  select etl.fy((now() at time zone 'Asia/Dhaka')::date) as cur,
         etl.fy(((now() at time zone 'Asia/Dhaka') - interval '1 year')::date) as prev
), tot as (
  select s.place_id,
         sum(s.n)::int as n_works, sum(s.taka) as taka,
         sum(s.n) filter (where s.fiscal_year = fy.cur)::int as n_works_fy,
         sum(s.taka) filter (where s.fiscal_year = fy.cur) as taka_fy,
         sum(s.n) filter (where s.fiscal_year = fy.prev)::int as n_works_prev_fy,
         sum(s.taka) filter (where s.fiscal_year = fy.prev) as taka_prev_fy,
         sum(s.n) filter (where s.stage = 'tender_open')::int as n_tender_open,
         -- n_under_way leaves out the works whose completion is not published: they are counted
         -- in n_completion_unpublished (works signed years ago are not "under way here")
         (sum(s.n) filter (where s.stage = 'under_way') - coalesce(sum(s.n_completion_unpublished), 0))::int as n_under_way,
         sum(s.n_completion_unpublished)::int as n_completion_unpublished,
         sum(s.n_overdue)::int as n_overdue,
         sum(s.n) filter (where s.stage = 'completed')::int as n_completed
    from pub_next.place_stat s cross join fy group by s.place_id
), here_only as (
  -- works whose finest place is this place itself ("somewhere in this district")
  select place_id, count(distinct work_id)::int as n
    from pub_next.work_place where place_id is not null and precision >= 3 group by place_id
), unplaced as (
  select office_district_id as place_id, count(*)::int as n
    from pub_next.work where best_precision = 6 and office_district_id is not null group by office_district_id
), base as (
  select p.place_id, p.tier,
         coalesce((select pc.cur_id from bld.place_cur pc where pc.place_id = p.parent_id), p.parent_id) as parent_id,
         p.population, fy.cur as fiscal_year, fy.prev as prev_fiscal_year,
         coalesce(t.n_works, 0) as n_works, coalesce(t.taka, 0) as taka,
         coalesce(t.n_works_fy, 0) as n_works_fy, coalesce(t.taka_fy, 0) as taka_fy,
         coalesce(t.n_works_prev_fy, 0) as n_works_prev_fy, coalesce(t.taka_prev_fy, 0) as taka_prev_fy,
         coalesce(t.n_tender_open, 0) as n_tender_open, coalesce(t.n_under_way, 0) as n_under_way,
         coalesce(t.n_completion_unpublished, 0) as n_completion_unpublished,
         coalesce(t.n_overdue, 0) as n_overdue, coalesce(t.n_completed, 0) as n_completed,
         coalesce(h.n, 0) as n_placed_here_only, coalesce(u.n, 0) as n_unplaced_office,
         case when p.population > 0 then round(coalesce(t.taka_fy, 0) / p.population, 2) end as taka_per_person_fy,
         case when p.population > 0 then round(coalesce(t.taka_prev_fy, 0) / p.population, 2) end as taka_per_person_prev_fy
    from pub_next.place p cross join fy
    left join tot t using (place_id)
    left join here_only h using (place_id)
    left join unplaced u using (place_id)
   where p.status = 'current'
), parent_med as (
  select parent_id, tier, percentile_cont(0.5) within group (order by taka_per_person_prev_fy) as med
    from base where taka_per_person_prev_fy is not null group by parent_id, tier
), national_med as (
  select tier, percentile_cont(0.5) within group (order by taka_per_person_prev_fy) as med
    from base where taka_per_person_prev_fy is not null group by tier
)
select b.*,
       -- rank among the current places of the same tier under the same parent: by taka per person
       -- in the previous (complete) fiscal year among those whose population is known; a place
       -- without one, by that year's taka among all. "4th of 12 upazilas … by value per person"
       -- counted a sibling with no population (review round 5: 125 upazilas in 14 districts), so
       -- n_siblings is the places of the same ranking and n_siblings_left_out the others.
       -- A place with nothing that year is not ranked: rank() gave every place tied at Tk 0 the
       -- rank after the last with money (review round 7: Keroa, Tk 0 in 2025-26, read "2nd of 10
       -- unions"; 1,750 union and pourashava pages). n_tied_in_parent is the others ranked the same.
       (case when coalesce(b.taka_prev_fy, 0) <= 0 then null
             when b.taka_per_person_prev_fy is not null
             then rank() over (partition by b.parent_id, b.tier, b.taka_per_person_prev_fy is not null
                               order by b.taka_per_person_prev_fy desc, b.taka_prev_fy desc)
             else rank() over (partition by b.parent_id, b.tier order by b.taka_prev_fy desc nulls last) end)::int as rank_in_parent,
       (case when coalesce(b.taka_prev_fy, 0) <= 0 then 0
             when b.taka_per_person_prev_fy is not null
             then count(*) over (partition by b.parent_id, b.tier, b.taka_per_person_prev_fy is not null,
                                              b.taka_per_person_prev_fy, b.taka_prev_fy) - 1
             else count(*) over (partition by b.parent_id, b.tier, b.taka_prev_fy) - 1 end)::int
         as n_tied_in_parent,
       (case when b.taka_per_person_prev_fy is not null
             then count(*) filter (where b.taka_per_person_prev_fy is not null) over (partition by b.parent_id, b.tier)
             else count(*) over (partition by b.parent_id, b.tier) end)::int as n_siblings,
       (case when b.taka_per_person_prev_fy is not null
             then count(*) filter (where b.taka_per_person_prev_fy is null) over (partition by b.parent_id, b.tier)
             else 0 end)::int as n_siblings_left_out,
       round(pm.med::numeric, 2) as parent_median_per_person_prev_fy,
       round(nm.med::numeric, 2) as national_median_per_person_prev_fy
  from base b
  left join parent_med pm on pm.parent_id is not distinct from b.parent_id and pm.tier = b.tier
  left join national_med nm on nm.tier = b.tier;
alter table pub_next.place_summary add primary key (place_id);
analyze pub_next.place_stat; analyze pub_next.place_summary;

\echo step 70 place_stat and place_summary
select (select count(*) from pub_next.place_stat) as place_stat_rows,
       (select count(*) from pub_next.place_summary) as place_summary_rows,
       (select count(*) from pub_next.place_summary where taka_per_person_prev_fy is not null) as with_per_person;
select tier, count(*) as places, sum(n_works) as works_counted, round(avg(n_works)) as avg_works,
       max(national_median_per_person_prev_fy) as national_median_tk_per_person_prev_fy
  from pub_next.place_summary group by tier order by tier;
