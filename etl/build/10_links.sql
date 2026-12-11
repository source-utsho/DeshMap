-- Step 10: which records belong together (plan package -> tender -> contract), decided once and
-- kept in bld.member. Rules (docs/DATA.md "Build as built"):
--   tender -> plan    same app_id and the tender's package text starts with "<package_no> ";
--                     several candidates: the one whose description equals the rest of the
--                     package text, then the most similar description, the longest package_no,
--                     a RevisePackage over a Package, the newest id.
--   contract -> tender  same tender_id (one contract per tender).
--   contract -> plan  only for a contract whose tender has no plan link: same package number
--                     (spaces ignored), plan fiscal year from three years before the fiscal year
--                     of the signing date up to it (and the next one for a contract signed in
--                     June, or in May when nothing earlier fits), titles that agree; same buying
--                     office name (first rule), else same organisation (second rule). Several
--                     plan lines left in the latest year: versions of one package when all are of
--                     one office (best title, RevisePackage, newest id), else not linked. Details
--                     and measurements below.
--   plan versions     a plan line that repeats another (same office, package number, year and
--                     title: an APP revision) joins that one's work, below.
--   contract -> cancelled tender (third rule, a re-tendered package), below.
--   A work is rooted at its plan package when it has one, else at its tender, else at its
--   contract. One plan package = one work, whatever number of tenders (re-tenders after a
--   cancellation) and contracts hang from it.

drop schema if exists bld cascade;
create schema bld;
\timing on

-- tender -> plan ---------------------------------------------------------------------------
-- the rule is the view etl.v_tender_plan (views.sql), shared with the hourly update
create table bld.tender_plan as select * from etl.v_tender_plan;
alter table bld.tender_plan add primary key (tender_id);

-- contract -> plan, for contracts the tender route does not reach -----------------------------
-- Rules revised after the third independent check (9 Dec 2026). Measured on the copy of that day
-- by applying them to the contracts the tender route links (the answer key):
--   * The office rule linked by package number alone; about 270 links had unrelated titles
--     ("Lube Oil, Gear Oil" joined to a plan for "Spare Parts of Travelling Band Screen", whose
--     open tender the contract then hid). It now needs titles that agree, like the second rule.
--   * Both rules took the latest plan year first and then required one package there; a package
--     number reused the next year ("W-1" every year) then won over the right, older plan, or two
--     plan lines of one package (an APP revision re-enters a package under a new id: same office,
--     package number and year, titles alike) left the contract unlinked (3,798 contract-only works
--     beside exactly one obvious plan-only twin, 3,361 beside two). Now the titles are matched
--     first, then the latest year; several plan lines left in that year that all belong to the
--     contract's office are versions of one package: the best title, a RevisePackage over a
--     Package, the newest package id (the tender route's own tie-break). In different offices of
--     one organisation they stay unlinked (ambiguous).
--   * The second rule read the contract list's title first; that list cuts the package number
--     off badly ("House/EM Electrical …"), 1,608 twins failed on it. The award page's package name
--     (its own package number cut off) comes first now, in both rules.
-- Agreement with the tender route: office rule 160,939 of 161,102 (99.90%; 99.95% when one plan
-- line fits, 94% among versions - the other version is the same package); organisation rule
-- 5,244 of 5,247 with one plan line, 23 of 25 with versions; several offices 0 of 1 (not linked).
-- Revised after the fourth independent check (9 Dec 2026), measured the same way:
--   * The window ended at the fiscal year of the signing date, but packages for the coming year
--     (outsourcing, yearly maintenance, medicine) are signed in May and June, before their plan
--     year starts: on the tender route 1,061 of 168,155 contracts (0.63%) have their plan in the
--     next fiscal year, 1,025 of them signed in June, 34 in May. A June contract now also sees
--     the next year's plans (the latest year wins, as before); a May contract only when no plan
--     of its own window agrees (a package number reused every year would otherwise take the
--     next year's plan: with May treated like June, 62 more wrong links).
--   * Titles of trigram similarity 0.5-0.9 agreed with the tender route only 101 times in 139:
--     right ones are mostly the same title behind the plan's own package code ("WR-160: Annual
--     maintenance …"), wrong ones a different object under the same number ("Supply of
--     Indigenous Buffalo" / "Supply of Murrah Buffalo"). Below 0.9 the titles must also contain
--     one another (etl.title_contained: the first 30 letters and digits of one occur in the
--     other): 97 of the 101 right links kept, 25 of the 38 wrong ones dropped.
create table bld.plan_key as
select id as plan_id, pkg_id::bigint as pkg_id, pkg_type,
       lower(regexp_replace(package_no, '\s+', '', 'g')) as pkg,
       lower(regexp_replace(pe_office, '[^a-zA-Z0-9]+', '', 'g')) as office,
       etl.name_key(organization) as org,
       left(financial_year, 4)::int as fy_start,
       left(etl.clean_title(package_description), 80) as title
  from src.egp_app_plan_line
 where financial_year ~ '^\d{4}-\d{4}$' and btrim(coalesce(package_no, '')) <> '';
create index on bld.plan_key (pkg);
analyze bld.plan_key;

create table bld.contract_key as
select c.id as contract_id,
       lower(regexp_replace(a.package_no, '\s+', '', 'g')) as pkg,
       lower(regexp_replace(a.procuring_entity, '[^a-zA-Z0-9]+', '', 'g')) as office,
       etl.name_key(coalesce(etl.blank(pe.agency), t.organization)) as org,
       left(etl.fy(coalesce(a.signed_on, c.signing_date)), 4)::int as fy_start,
       extract(month from coalesce(a.signed_on, c.signing_date))::int as signed_month,
       left(etl.clean_title(etl.strip_package(a.package_name, a.package_no)), 80) as award_title,
       left(etl.clean_title(c.title), 80) as list_title
  from src.egp_contracts c
  join src.egp_award_detail a using (tender_id)
  left join src.egp_award_page_extra pe using (tender_id)
  left join src.egp_tender_detail t on t.tender_id = c.tender_id
 where not exists (select 1 from bld.tender_plan tp where tp.tender_id = c.tender_id)
   and btrim(coalesce(a.package_no, '')) <> '' and coalesce(a.signed_on, c.signing_date) is not null;
analyze bld.contract_key;

-- every plan line with the contract's package number, of its office or organisation, planned in
-- the three fiscal years up to the one the contract was signed in, or the next one when it was
-- signed in May or June; agree = the titles agree (similarity >= 0.9, or >= 0.5 and one contains
-- the other)
create table bld.contract_plan_cand as
select x.*, x.sim >= 0.9 or (x.sim >= 0.5 and x.contained) as agree
  from (
    select c.contract_id, k.plan_id, k.pkg_id, k.pkg_type, k.fy_start, k.office as plan_office,
           k.office = c.office as same_office, k.org = c.org as same_org,
           k.fy_start > c.fy_start as next_fy, c.signed_month,
           greatest(coalesce(similarity(c.award_title, k.title), 0), coalesce(similarity(c.list_title, k.title), 0)) as sim,
           etl.title_contained(c.award_title, k.title) or etl.title_contained(c.list_title, k.title) as contained,
           (c.award_title is null and c.list_title is null) or k.title is null as no_title
      from bld.contract_key c
      join bld.plan_key k on k.pkg = c.pkg and (k.office = c.office or k.org = c.org)
     where k.fy_start between c.fy_start - 3 and c.fy_start
        or (k.fy_start = c.fy_start + 1 and c.signed_month in (5, 6))) x;
create index on bld.contract_plan_cand (contract_id);
-- a May contract takes the next year's plan only when no plan of its own window agrees
delete from bld.contract_plan_cand x
 where x.next_fy and x.signed_month = 5
   and exists (select 1 from bld.contract_plan_cand o
                where o.contract_id = x.contract_id and not o.next_fy
                  and ((o.same_office and (o.no_title or o.agree)) or (o.same_org and not o.no_title and o.agree)));
analyze bld.contract_plan_cand;

-- first rule: same office; titles agree (or no title on one side to compare)
create table bld.contract_plan as
with o as (
  select *, max(fy_start) over (partition by contract_id) as best_fy
    from bld.contract_plan_cand where same_office and (no_title or agree)
)
select distinct on (contract_id) contract_id, plan_id, 'office'::text as rule,
       count(*) over (partition by contract_id)::int as n_versions
  from o where fy_start = best_fy
 order by contract_id, sim desc, (pkg_type = 'RevisePackage') desc, pkg_id desc;
alter table bld.contract_plan add primary key (contract_id);
analyze bld.contract_plan;

-- second rule: e-GP spells one office differently from list to list (Comilla / Cumilla,
-- "Noakhali O&M Division" / "Noakhali WD Division, BWDB", "Tangail Pourashava" / "Office Of The
-- Tangail Pourashava, Tangail"), so the organisation stands in for the office; the titles must
-- agree (no title is no evidence here); versions only when all are of one office.
insert into bld.contract_plan (contract_id, plan_id, rule, n_versions)
with o as (
  select x.*, max(fy_start) over (partition by contract_id) as best_fy
    from bld.contract_plan_cand x
   where same_org and not no_title and agree
     and not exists (select 1 from bld.contract_plan cp where cp.contract_id = x.contract_id)
), t as (
  -- (window functions, not a join of two CTEs: the planner expects one row from the anti join
  -- and a nested loop over 90,000 x 90,000 took five minutes)
  select o.*, count(*) over w as n_versions, min(plan_office) over w = max(plan_office) over w as one_office
    from o where fy_start = best_fy
  window w as (partition by contract_id)
)
select distinct on (contract_id) contract_id, plan_id, 'organisation_title', n_versions::int
  from t where one_office
 order by contract_id, sim desc, (pkg_type = 'RevisePackage') desc, pkg_id desc;

-- One package number reused for different objects (review round 5, 10 Dec 2026): an office that
-- numbers its packages "WD-05/TMED/7016" year after year, or one programme's packages for many
-- schools, gives contracts for different objects the same number, and their first 80 characters
-- are the programme's boilerplate ("Construction of Single Storey Academic Building With 4-Storied
-- Foundation Including …"), so both agreed with the plan: C-320391 (Alhaz Atik Ambia Dakhil
-- Madrasa, Kendua) and C-346815 (Patli Mohidul Ulum Dakhil Madrasa, Netrokona Sadar) were one
-- work of Tk 2.2 crore under one plan's estimate. When a plan gets contracts of more than one
-- tender, a contract linked by these rules stays only when its whole title agrees with the plan's
-- (similarity >= 0.9) or names the same places: the upazilas, districts and towns its words name,
-- and its road number (N-/R-/Z-). Otherwise it is a work of its own. Sub-heads of one project
-- ("… Trade Fair 2020 … Sub-Head Installation & Operation of …") name the same places and stay.
-- Measured on 10 Dec 2026: 57 of the 374 contracts of 176 such plans left; each of 30 read was a
-- different school, madrasa, clinic or road.
create table bld.place_word as
select distinct alias_norm as pw from pub_next.place_alias
 where tier in ('upazila', 'district', 'city_corporation', 'pourashava') and alias_norm ~ '^[a-z]{4,}$'
   and alias_norm not in ('sadar', 'city', 'model', 'town', 'char', 'bazar', 'nagar', 'para', 'road', 'north', 'south',
                          'east', 'west', 'school', 'college', 'high', 'mohila');
alter table bld.place_word add primary key (pw);

-- (in schema bld, which each build drops: not one of the rules etl.rules_md5 fingerprints)
create or replace function bld.title_places(t text) returns text[]
language sql stable parallel safe as $$
  select coalesce(array_agg(distinct x.w order by x.w), '{}')
    from regexp_split_to_table(public.dm_norm(coalesce(t, '')), '\s+') as x(w)
   where exists (select 1 from bld.place_word p where p.pw = x.w)
$$;
create or replace function bld.title_roads(t text) returns text[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(distinct m[1] || m[2] order by m[1] || m[2]), '{}') from regexp_matches(upper(coalesce(t, '')), '\m([NRZ])[\s-]?(\d{3,4})\M', 'g') m
$$;

create table bld.contract_plan_split as
with links as (
  select cp.plan_id, cp.contract_id, c.tender_id, true as by_rule from bld.contract_plan cp join src.egp_contracts c on c.id = cp.contract_id
  union all
  select tp.plan_id, c.id, c.tender_id, false from bld.tender_plan tp join src.egp_contracts c using (tender_id)
), multi as (
  select plan_id from links group by plan_id having count(distinct tender_id) > 1
), t as (
  select l.plan_id, l.contract_id, etl.clean_title(p.package_description) as ptitle,
         etl.clean_title(etl.strip_package(a.package_name, a.package_no)) as atitle, etl.clean_title(c.title) as ltitle
    from links l join multi using (plan_id)
    join src.egp_app_plan_line p on p.id = l.plan_id
    join src.egp_contracts c on c.id = l.contract_id
    left join src.egp_award_detail a on a.tender_id = c.tender_id
   where l.by_rule
), d as (
  select t.*, greatest(coalesce(similarity(atitle, ptitle), 0), coalesce(similarity(ltitle, ptitle), 0)) as sim_full,
         bld.title_places(ptitle) as pplaces, bld.title_places(coalesce(atitle, ltitle)) as cplaces,
         bld.title_roads(ptitle) as proads, bld.title_roads(coalesce(atitle, ltitle)) as croads
    from t
)
select contract_id, plan_id, sim_full, pplaces, cplaces, proads, croads from d
 where sim_full < 0.9
   and ((pplaces <> cplaces and cardinality(pplaces) > 0 and cardinality(cplaces) > 0)
     or (proads <> croads and cardinality(proads) > 0 and cardinality(croads) > 0));
delete from bld.contract_plan cp using bld.contract_plan_split s where s.contract_id = cp.contract_id;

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

-- Plan versions (fourth independent check, 9 Dec 2026): an APP revision re-enters a package
-- under a new id, and only one line gets the tender or contract, so the other stayed a plan-only
-- work: the package showed twice, once under way and once planned (4,604 works, Tk 80.5 bn
-- counted twice in planned totals; 1,428 shown as upcoming). Two plan lines of the same office,
-- package number (spaces ignored), fiscal year and title (the whole cleaned description, letters
-- and digits only, case ignored) are one package: the lines without a tender or contract join
-- the work of the one that has one; when none has, the lines join the RevisePackage, else the
-- newest package id. When two or more lines of a group have their own tender or contract the
-- group is left alone (each is a work). Only identical titles: where two lines of one office,
-- number and year with titles of trigram similarity >= 0.8 but not identical both had a contract,
-- 388 of 492 pairs went to different firms (two packages); with identical titles 11 of 159.
create table bld.plan_linked as
select plan_id from bld.tender_plan union select plan_id from bld.contract_plan;
alter table bld.plan_linked add primary key (plan_id);

create table bld.plan_version as
with v as (
  select k.plan_id, k.pkg_id, k.pkg_type, k.pkg, k.office, k.fy_start,
         etl.title_norm(etl.clean_title(p.package_description)) as ntitle,
         l.plan_id is not null as linked
    from bld.plan_key k
    join src.egp_app_plan_line p on p.id = k.plan_id
    left join bld.plan_linked l on l.plan_id = k.plan_id
), g as (
  select v.*, count(*) over w as n_lines, count(*) filter (where linked) over w as n_linked,
         first_value(plan_id) over (w order by linked desc, (pkg_type = 'RevisePackage') desc, pkg_id desc, plan_id desc) as head
    from v where ntitle is not null
  window w as (partition by pkg, office, fy_start, ntitle)
)
select plan_id, head as head_plan_id, n_linked
  from g where n_lines > 1 and n_linked <= 1 and plan_id <> head;
alter table bld.plan_version add primary key (plan_id);

-- membership ----------------------------------------------------------------------------------
create table bld.member (
  record_id text primary key,
  kind      text not null,
  root_id   text not null,
  link      text            -- how the record joined its root: tender_plan, contract_tender,
                            -- contract_plan, contract_retender, plan_version
);

insert into bld.member
select 'P-' || p.id, 'plan', 'P-' || coalesce(v.head_plan_id, p.id), case when v.plan_id is not null then 'plan_version' end
  from src.egp_app_plan_line p left join bld.plan_version v on v.plan_id = p.id;

insert into bld.member
select 'T-' || t.tender_id, 'tender',
       coalesce('P-' || tp.plan_id, 'P-' || cp.plan_id, 'T-' || t.tender_id),
       case when tp.plan_id is not null then 'tender_plan' when cp.plan_id is not null then 'contract_plan' end
  from src.egp_tender_detail t
  left join bld.tender_plan tp using (tender_id)
  left join src.egp_contracts c using (tender_id)
  left join bld.contract_plan cp on cp.contract_id = c.id
 -- the e-GP system's demonstration notice is not a work (etl.is_test_notice; views.sql)
 where not etl.is_test_notice(t.brief_description);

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
-- Headings (third independent check, 9 Dec 2026: about 26% of the lines): many portals put the
-- programme in the title column ("কাবিখা", "টিআর", "এলজিএসপি-২", "উন্নয়ন সহায়তা তহবিল"), and their
-- tables carry header and total rows ("প্রকল্পের নাম", "মোট") and social-allowance heads ("বয়স্ক
-- ভাতা"). Such a title names no object (etl.work_type 'other', no verb of work) and the same title
-- stands on three or more portals: it is a heading, not a work. When the line's description
-- names a work ("ভরপূর্নি বাজারের মাটি ভরাট প্রকল্প") that is the title shown (the heading stays in
-- detail.title_as_printed); a description that is a whole pasted table is not used. A title made
-- only of the collector's redaction marks (a beneficiary roster) is not a work either.
-- Fourth independent check (9 Dec 2026): a heading usually printed as one word names a sector or
-- programme even when the classifier gives it a type ("স্বাস্থ্য", health, on 4 portals; "ভিজিডি" -
-- also "ভি জি ডি", "ভিজিডি 2017-2018" - and "ভিজিএফ", the VGD and VGF allowances, on 23 and 18); a
-- description of one word ("RICE") does not name a work; a title that is a link ("CLICK AND
-- DOWNLOAD http://…") is not a work.
create table bld.portal_heading as
select regexp_replace(lower(title), '[^a-zঀ-৿]+', '', 'g') as tnorm, count(*) as lines,
       count(distinct host) as portals, min(title) as example
  from src.portal_local_work
 where not is_header_repeat and btrim(coalesce(title, '')) <> ''
 group by 1
having count(distinct host) >= 3
   and (bool_and(etl.work_type(title, null) = 'other') or mode() within group (order by btrim(title)) !~ '\s')
   -- (either encoding of য়: etl.bn_fold)
   and bool_and(etl.bn_fold(title) !~ etl.bn_fold('(নির্মাণ|নির্মান|মেরামত|সংস্কার|ভরাট|খনন|স্থাপন|সরবরাহ|ক্রয়|বিতরণ|বিতরন|পাকাকরণ|ঢালাই|উন্নয়ন কাজ)'));
alter table bld.portal_heading add primary key (tnorm);

create table bld.local_work as
with w0 as (
  select 'L-' || substr(md5(host || '|' || source_path || '|' || row_no), 1, 12) as record_id, w.*,
         exists (select 1 from bld.portal_heading h where h.tnorm = regexp_replace(lower(w.title), '[^a-zঀ-৿]+', '', 'g'))
           -- a title that names a list ("টি আর প্রকল্পের তালিকা", "কাবিখা প্রকল্পের তালিকা", "বন্যা
           -- দুর্গতদের অগ্রাধিকার তালিকা") or a selection of beneficiaries ("উপকারভোগী মহিলা নির্বাচন")
           -- is a whole document, not one work: a heading too (review round 3: 518 titles with তালিকা)
           or w.title ~ 'তালিকা' or w.title ~ '(উপকারভোগী|উপকারভোগি|ভাতাভোগী).*(নির্বাচন|বাছাই)' as heading
    from src.portal_local_work w
   where not is_header_repeat and btrim(coalesce(title, '')) <> ''
), w1 as (
  select w0.*,
         case when not heading then btrim(title)
              when etl.work_type(description, null) <> 'other'
                   and description !~ '^\s*(ক্রমিক|ক্রঃ|ক্র:|ক্র\.|ক্র\s|প্রকল্পের তালিকা|প্রকল্পের নাম)'
                   and description !~ 'তালিকা'
                   and length(description) <= 400
                   and btrim(description) ~ '\S\s+\S'
              then nullif(btrim(regexp_replace(description, '^\s*[০-৯0-9]{1,3}\s*[।.)]\s*', '')), '') end as title_shown
    from w0
)
select w.* from w1 w
 where btrim(coalesce(title_shown, '')) <> ''
   and btrim(title_shown) !~ '^\[[^\]]*অপসারিত[^\]]*\]$'
   and regexp_replace(regexp_replace(title_shown, '\[[^][]*\]', '', 'g'), '\[[^][]*\]', '', 'g') ~ '[A-Za-zঀ-৿]'
   and btrim(title_shown) !~ '^[0-9০-৯.,/=:;()%৳+*\s-]+$'
   and title_shown !~* '(https?://|www\.|click\s*(and|&)\s*download)'
   and not (title_shown !~ '[ঀ-৿]' and title_shown ~ '[†‡©®ÖÕØ¨ÒÓÔ¯¤¢£¥ÿ¦Ð]')
   -- an English title on these Bangla portals that names no object is a programme name or a
   -- test entry ("LGSP-2", "T R", "fdd", "Test project"): 122 lines on 9 Dec 2026
   and not (title_shown !~ '[ঀ-৿]' and etl.work_type(title_shown, null) = 'other')
   -- the portal's "being updated" placeholder ("পোর্টাল আপডেটের কাজ চলছে", "আপডেট চলছে দয়া করে
   -- অপেক্ষা করুন", "এলজিএসপি-3 update") is not a work (review round 7: 15 shown as planned works)
   and etl.bn_fold(title_shown) !~ etl.bn_fold('(পোর্টাল\s*আপডেট|আপডেট(ের)?\s+(কাজ\s+)?চলছে|অপেক্ষা\s+করুন|তথ্য\s+(দেয়া|দেওয়া)\s+হবে)')
   and title_shown !~* '^\s*\S+\s+update\s*$'
   and not exists (select 1 from pub_next.place_alias a
                    where a.alias_norm = public.dm_norm(regexp_replace(btrim(w.title_shown), '[।.,;:\s]+$', '')));
alter table bld.local_work add primary key (record_id);
-- Some portals' host names end in underscores ("chawgangaup.kishoreganj.gov.bd______", 5 hosts and
-- 40 works on 9 Dec 2026): the office and place joins on the host failed, so those works had no
-- office and no place. The record id above keeps the host as collected (ids stay stable).
update bld.local_work set host = regexp_replace(host, '_+$', '') where host ~ '_$';

insert into bld.member select record_id, 'local_work', record_id, null from bld.local_work;
-- Not the e-GP rows of gov_projects (data_source 'egp', 217 on 9 Dec 2026): they are copies of
-- contracts DeshMap already has (each matches a contract signed that day for the same value), with
-- the signing date in 'deadline' and the contract value in 'allocated_amount', and most titles are
-- scraped list text ("Construction of Rigid Pa...\nmore\n15-Jan-2026"). Shown as development-
-- programme projects they told people a signed contract "was due to finish" on its signing day and
-- counted its money twice (review round 3).
-- Nor the Election Commission's projects about voting and the electoral process (etl.election_work;
-- independent check of R1: "দেশের বাইরে ভোটদান সিস্টেম উন্নয়ন এবং বাস্তবায়ন", 3 on 11 Dec 2026):
-- CLAUDE.md, nothing election-related; the owner has not ruled on them.
insert into bld.member select 'G-' || id, 'project', 'G-' || id, null from src.gov_projects
 where coalesce(data_source, '') <> 'egp' and not etl.election_work(concat_ws(' ', title, title_bn));

create index on bld.member (root_id);
analyze bld.member;

\echo step 10 links
select rule, count(*) as contracts, count(*) filter (where n_versions > 1) as among_versions from bld.contract_plan group by rule
union all select 'retender', count(*), null from bld.contract_retender
union all select 'split off (one number, different objects)', count(*), null from bld.contract_plan_split order by 1;
select count(*) filter (where c.fy_start = k.fy_start - 1) as contracts_on_next_year_plan
  from bld.contract_plan cp join bld.contract_key c using (contract_id) join bld.plan_key k on k.plan_id = cp.plan_id;
select case when n_linked = 1 then 'beside a tender or contract' else 'plan-only versions' end as plan_versions,
       count(*) as lines from bld.plan_version group by 1 order by 1;
select kind, count(*) as records, count(*) filter (where link is not null) as linked,
       count(*) filter (where link = 'tender_plan') as by_tender_plan,
       count(*) filter (where link = 'contract_tender') as by_contract_tender,
       count(*) filter (where link = 'contract_plan') as by_contract_plan,
       count(*) filter (where link = 'contract_retender') as by_contract_retender,
       count(*) filter (where link = 'plan_version') as by_plan_version
  from bld.member group by kind order by kind;
select count(distinct root_id) as works from bld.member;
