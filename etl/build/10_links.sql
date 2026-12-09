-- Step 10: which records belong together (plan package -> tender -> contract), decided once and
-- kept in bld.member. Rules (docs/DATA.md "Build as built"):
--   tender -> plan    same app_id and the tender's package text starts with "<package_no> ";
--                     several candidates: the one whose description equals the rest of the
--                     package text, then the most similar description, the longest package_no,
--                     a RevisePackage over a Package, the newest id.
--   contract -> tender  same tender_id (one contract per tender).
--   contract -> plan  only for a contract whose tender has no plan link: same package number
--                     (spaces ignored) and same buying office name, plan year from three years
--                     before the signing year up to the signing year; used only when one package
--                     fits (or one package is in the latest fitting year). Checked against the
--                     tender route where both exist: 99.97% agree.
--   contract -> plan, second rule, for contracts neither rule above reaches: e-GP spells the same
--                     office differently from list to list (Comilla / Cumilla, "Noakhali O&M
--                     Division" / "Noakhali WD Division, BWDB", "Tangail Pourashava" / "Office Of
--                     The Tangail Pourashava, Tangail"), so the office name is replaced by the
--                     organisation: same organisation, same package number (spaces ignored), plan
--                     year in the same window, exactly one package in the latest fitting year,
--                     and titles that agree (trigram similarity of the first 80 characters of the
--                     cleaned titles >= 0.5). Measured on 9 Dec 2026 by applying it to contracts
--                     the tender route links: 156,181 of 156,236 agree (99.965%; the others are
--                     the same package planned twice); on contracts the office rule links,
--                     509,357 of 509,363.
--   A work is rooted at its plan package when it has one, else at its tender, else at its
--   contract. One plan package = one work, whatever number of tenders (re-tenders after a
--   cancellation) and contracts hang from it.

drop schema if exists bld cascade;
create schema bld;

-- tender -> plan ---------------------------------------------------------------------------
-- the rule is the view etl.v_tender_plan (views.sql), shared with the hourly update
create table bld.tender_plan as select * from etl.v_tender_plan;
alter table bld.tender_plan add primary key (tender_id);

-- contract -> plan, for contracts the tender route does not reach -----------------------------
create table bld.plan_key as
select id as plan_id,
       lower(regexp_replace(package_no, '\s+', '', 'g')) as pkg,
       lower(regexp_replace(pe_office, '[^a-zA-Z0-9]+', '', 'g')) as office,
       left(financial_year, 4)::int as fy_start
  from src.egp_app_plan_line
 where financial_year ~ '^\d{4}-\d{4}$';
create index on bld.plan_key (pkg, office);
analyze bld.plan_key;

create table bld.contract_plan as
with c as (
  select c.id as contract_id,
         lower(regexp_replace(a.package_no, '\s+', '', 'g')) as pkg,
         lower(regexp_replace(a.procuring_entity, '[^a-zA-Z0-9]+', '', 'g')) as office,
         left(etl.fy(c.signing_date), 4)::int as fy_start
    from src.egp_contracts c
    join src.egp_award_detail a using (tender_id)
   where not exists (select 1 from bld.tender_plan tp where tp.tender_id = c.tender_id)
     and a.package_no is not null and a.procuring_entity is not null
), cand as (
  select c.contract_id, k.plan_id, k.fy_start,
         max(k.fy_start) over (partition by c.contract_id) as best_fy
    from c join bld.plan_key k using (pkg, office)
   where k.fy_start between c.fy_start - 3 and c.fy_start
)
select contract_id, min(plan_id) as plan_id
  from cand
 where fy_start = best_fy
 group by contract_id
having count(*) = 1;
alter table bld.contract_plan add primary key (contract_id);
alter table bld.contract_plan add column rule text not null default 'office';

-- second rule: organisation instead of office name, confirmed by the title
create table bld.plan_key_org as
select id as plan_id,
       lower(regexp_replace(package_no, '\s+', '', 'g')) as pkg,
       etl.name_key(organization) as org,
       left(financial_year, 4)::int as fy_start,
       left(etl.clean_title(package_description), 80) as title
  from src.egp_app_plan_line
 where financial_year ~ '^\d{4}-\d{4}$' and etl.name_key(organization) is not null
   and btrim(coalesce(package_no, '')) <> '';
create index on bld.plan_key_org (org, pkg);
analyze bld.plan_key_org;

insert into bld.contract_plan (contract_id, plan_id, rule)
with c as (
  select c.id as contract_id,
         lower(regexp_replace(a.package_no, '\s+', '', 'g')) as pkg,
         etl.name_key(coalesce(etl.blank(pe.agency), t.organization)) as org,
         left(etl.fy(coalesce(a.signed_on, c.signing_date)), 4)::int as fy_start,
         left(coalesce(etl.clean_title(c.title), etl.clean_title(a.package_name)), 80) as title
    from src.egp_contracts c
    join src.egp_award_detail a using (tender_id)
    left join src.egp_award_page_extra pe using (tender_id)
    left join src.egp_tender_detail t on t.tender_id = c.tender_id
   where not exists (select 1 from bld.tender_plan tp where tp.tender_id = c.tender_id)
     and not exists (select 1 from bld.contract_plan cp where cp.contract_id = c.id)
     and btrim(coalesce(a.package_no, '')) <> ''
), cand as (
  select c.contract_id, k.plan_id, k.fy_start, similarity(c.title, k.title) as sim,
         max(k.fy_start) over (partition by c.contract_id) as best_fy
    from c join bld.plan_key_org k using (org, pkg)
   where k.fy_start between c.fy_start - 3 and c.fy_start
)
select contract_id, min(plan_id), 'organisation_title'
  from cand
 where fy_start = best_fy
 group by contract_id
having count(*) = 1 and max(sim) >= 0.5;

-- third rule, a re-tendered package: the package's tender was cancelled and the contract was
-- later signed under a new tender whose notice was never captured, so the contract has no tender
-- to follow, and the package was often planned twice (two APP revisions), so neither plan rule
-- finds one plan. The plan / tender work then stayed "cancelled" beside a contract-only work for
-- the same package (independent check, 9 Dec 2026: C-780688 / T-153824). The contract joins the
-- work of the cancelled tender when: same organisation, same package number (spaces ignored;
-- the plan's when the tender has one, else the first word of the tender's package text), signed
-- after that tender closed and at most 400 days later, titles alike (trigram similarity of the
-- first 80 characters >= 0.5), the tender has no contract of its own, and exactly one tender fits.
create table bld.contract_retender as
with c as (
  select c.id as contract_id,
         lower(regexp_replace(a.package_no, '\s+', '', 'g')) as pkg,
         etl.name_key(coalesce(etl.blank(pe.agency), c.ministry)) as org,
         coalesce(a.signed_on, c.signing_date) as signed_on,
         left(coalesce(etl.clean_title(a.package_name), etl.clean_title(c.title)), 80) as title
    from src.egp_contracts c
    join src.egp_award_detail a using (tender_id)
    left join src.egp_award_page_extra pe using (tender_id)
   where not exists (select 1 from src.egp_tender_detail t where t.tender_id = c.tender_id)
     and not exists (select 1 from bld.contract_plan cp where cp.contract_id = c.id)
     and btrim(coalesce(a.package_no, '')) <> ''
), t as (
  select t.tender_id, etl.name_key(t.organization) as org,
         lower(regexp_replace(coalesce(p.package_no, split_part(t.package, ' ', 1)), '\s+', '', 'g')) as pkg,
         t.closes_at_local::date as closes_on,
         left(coalesce(etl.clean_title(t.brief_description), etl.clean_title(t.package)), 80) as title
    from src.egp_tender_detail t
    join src.egp_tender_status s using (tender_id)
    left join bld.tender_plan tp using (tender_id)
    left join src.egp_app_plan_line p on p.id = tp.plan_id
   where s.status = 'cancelled'
     and not exists (select 1 from src.egp_contracts x where x.tender_id = t.tender_id)
)
select c.contract_id, min(t.tender_id) as tender_id
  from c join t using (org, pkg)
 where c.signed_on > t.closes_on and c.signed_on <= t.closes_on + 400
   and similarity(c.title, t.title) >= 0.5
 group by c.contract_id
having count(*) = 1;
alter table bld.contract_retender add primary key (contract_id);

-- membership ----------------------------------------------------------------------------------
create table bld.member (
  record_id text primary key,
  kind      text not null,
  root_id   text not null,
  link      text            -- how the record joined its root: tender_plan, contract_tender, contract_plan
);

insert into bld.member
select 'P-' || id, 'plan', 'P-' || id, null from src.egp_app_plan_line;

insert into bld.member
select 'T-' || t.tender_id, 'tender',
       coalesce('P-' || tp.plan_id, 'P-' || cp.plan_id, 'T-' || t.tender_id),
       case when tp.plan_id is not null then 'tender_plan' when cp.plan_id is not null then 'contract_plan' end
  from src.egp_tender_detail t
  left join bld.tender_plan tp using (tender_id)
  left join src.egp_contracts c using (tender_id)
  left join bld.contract_plan cp on cp.contract_id = c.id;

insert into bld.member
select 'C-' || c.id, 'contract',
       coalesce(m.root_id, 'P-' || cp.plan_id, mr.root_id, 'C-' || c.id),
       case when m.record_id is not null then 'contract_tender' when cp.plan_id is not null then 'contract_plan'
            when mr.record_id is not null then 'contract_retender' end
  from src.egp_contracts c
  left join bld.member m on m.record_id = 'T-' || c.tender_id
  left join bld.contract_plan cp on cp.contract_id = c.id
  left join bld.contract_retender rt on rt.contract_id = c.id
  left join bld.member mr on mr.record_id = 'T-' || rt.tender_id;

-- union / upazila portal works: no stable id in the source, so the id is a hash of where the
-- line was read (host, saved page, row). Header rows repeated inside a table, lines without a
-- title and lines whose title is only the collector's privacy mark are not works.
-- Also not works (measured 9 Dec 2026): a "title" that is only a number or an amount (a misread
-- column or a budget line: "৮", "১৬,৬৪,৪৮৯/৭৬"; 492 lines), a title in the legacy SutonnyMJ font
-- encoding (Latin letters standing for Bangla ones, "jvB‡mÝ I cviwgU wd"; budget heads, fees,
-- table headers, and the text cannot be shown as it is; 80) and a title that is only a place
-- name (99).
create table bld.local_work as
select 'L-' || substr(md5(host || '|' || source_path || '|' || row_no), 1, 12) as record_id, w.*
  from src.portal_local_work w
 where not is_header_repeat
   and btrim(coalesce(title, '')) <> ''
   and btrim(title) !~ '^\[[^\]]*অপসারিত[^\]]*\]$'
   and btrim(title) !~ '^[0-9০-৯.,/=:;()%৳+*\s-]+$'
   and not (title !~ '[ঀ-৿]' and title ~ '[†‡©®ÖÕØ¨ÒÓÔ¯¤¢£¥ÿ¦Ð]')
   -- an English title on these Bangla portals that names no object is a programme name or a
   -- test entry ("LGSP-2", "T R", "fdd", "Test project"): 122 lines on 9 Dec 2026
   and not (title !~ '[ঀ-৿]' and etl.work_type(title, null) = 'other')
   and not exists (select 1 from pub_next.place_alias a
                    where a.alias_norm = public.dm_norm(regexp_replace(btrim(w.title), '[।.,;:\s]+$', '')));
alter table bld.local_work add primary key (record_id);

insert into bld.member select record_id, 'local_work', record_id, null from bld.local_work;
insert into bld.member select 'G-' || id, 'project', 'G-' || id, null from src.gov_projects;

create index on bld.member (root_id);
analyze bld.member;

\echo step 10 links
select rule, count(*) as contracts from bld.contract_plan group by rule
union all select 'retender', count(*) from bld.contract_retender order by 1;
select kind, count(*) as records, count(*) filter (where link is not null) as linked,
       count(*) filter (where link = 'tender_plan') as by_tender_plan,
       count(*) filter (where link = 'contract_tender') as by_contract_tender,
       count(*) filter (where link = 'contract_plan') as by_contract_plan,
       count(*) filter (where link = 'contract_retender') as by_contract_retender
  from bld.member group by kind order by kind;
select count(distinct root_id) as works from bld.member;
