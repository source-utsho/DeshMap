-- Step 12 (round 2, R1): records from the other warehouse sources DeshMap copies
-- (docs/DATA.md "Other sources (round 2, R1)"), as rows in pub.record's shape (bld.x_record; step
-- 20 adds them to pub_next.record) and their place in a work (bld.member). A record that is about
-- a work DeshMap already has joins that work; it never makes a second one:
--   adp_project     A-<code>        joins the gov_projects project (G-) of the same ADP code
--   ecnec_approval  E-<record_id>   joins the ADP project of the code the warehouse linked (exact
--                                   Bangla name), else the other approvals of the same project
--                                   (a revision: the name without "(Nth revised)")
--   wb_award        WN-<notice_id>  joins the e-GP work of the tender the warehouse's matcher found
--                                   (core.tender_match, usable), else of the one e-GP contract with
--                                   the same package number, signed within a year before the notice
--                                   (or 120 days after it), for the same taka value (within 1%)
--   wb_contract     WC-<contr_id>   joins the award notice of the same project and reference
--                                   (when it is the only one)
--   bppa_award      B-<record_id>   joins the e-GP work of the matched tender (tender_match), else
--                                   of the tender id printed in the report
--   bppa_noa        BN-<noa_id>     the same
--   aiib_contract   MC-<hex>-<n>    joins the BPPA report the warehouse linked (mdb_award_link)
--   mdb_award       MN-<bank>-<key> the same
--   aid_project     ER-<aims_id>, relief_order R-<id>, relief_local DL-<id>,
--   agency_project  AP-<12 hex>     a work of their own
-- Independent check of R1 (11 Dec 2026): a World Bank contract that is an e-GP contract (same
-- package number, signed the same day, 70-130 taka a dollar) and an AIIB contract (same package,
-- same year, same value) join the e-GP work, and the notice they belong to with them; an ECNEC
-- approval, an aid project or an agency list's project whose title is exactly that of one
-- existing project joins it. Titles that are letters or name a person are not shown
-- (etl.award_title, etl.names_person); projects and awards about elections are not records
-- (etl.election_work); a relief office's staff and office matters are not (etl.relief_notice_kept).
-- Left out, with the reason in docs/DATA.md: ADP codes with no readable name, the World Bank's
-- procurement plans (wb_plan_activity), JICA's amount lines, relief_allocation, ADB.

drop table if exists bld.x_record, bld.x_member, bld.adp_code, bld.adp_book_last, bld.egp_tender_root, bld.x_egp_link;
\timing on
-- (run again on its own, the step replaces its members)
delete from bld.member where etl.kind_family(kind) in ('award', 'order') or kind in ('adp_project', 'aid_project', 'agency_project');

-- the work (root) of each e-GP tender: its contract's, else the tender's own
create table bld.egp_tender_root as
select distinct on (tender_id) tender_id, root_id
  from (select c.tender_id, m.root_id, 1 as pref
          from src.egp_contracts c join bld.member m on m.record_id = 'C-' || c.id
         where c.tender_id is not null
        union all
        select t.tender_id, m.root_id, 2
          from src.egp_tender_detail t join bld.member m on m.record_id = 'T-' || t.tender_id) x
 order by tender_id, pref;
alter table bld.egp_tender_root add primary key (tender_id);

create table bld.x_record (
  record_id text primary key, kind text not null, source_key bigint, tender_id bigint, work_id bigint,
  source_url text, title_en text, title_bn text, description text, ministry text, organization text,
  office_name text, procurement_nature text, procurement_method text, funding_source text,
  development_partner text, project_code text, project_name text, package_no text,
  value_taka numeric, value_kind text, fiscal_year text, published_at timestamptz,
  closes_at timestamptz, opens_at timestamptz, signed_at date, planned_start date,
  planned_completion date, actual_end date, status text, firm_id bigint, n_bids int,
  official_name text, official_designation text, official_phone text, official_email text,
  office_address text, detail jsonb, synced_at timestamptz
);
-- record_id, kind, root_id, link (as bld.member)
create table bld.x_member (record_id text primary key, kind text not null, root_id text, link text);

-- A. ADP projects ---------------------------------------------------------------------------------
-- One record per 9-digit ADP code, from the ADP 2026-27 allocations and the ADP / RADP books of
-- 2020-21 to 2025-26. The Bangla books print names in a broken font (some conjuncts are private-use
-- characters): a code is taken only with a name readable elsewhere - the 2026-27 allocation list,
-- the engine's project registry, gov_projects, or the English book of 2025-26. 1,674 codes of the
-- older books have none (10 Dec 2026) and are left out until the warehouse repairs the font.
create table bld.adp_book_last as
select distinct on (project_code) *
  from src.adp_book_project
 order by project_code, book_fy desc, (book_kind = 'RADP') desc, (book_edition = 'english') desc, seq;
alter table bld.adp_book_last add primary key (project_code);

create table bld.adp_code as
with codes as (
  select project_code as code from src.adp_project_allocation
  union select project_code from src.adp_book_project
), eng as (
  select distinct on (project_code) project_code,
         etl.blank(regexp_replace(project_name_raw,
           '\s*\(\s*\d{1,2}/\d{1,2}/\d{4}\s*-\s*\d{1,2}/\d{1,2}/\d{4}\s*\)\s*(approved|unapproved|not approved)?\.?\s*$', '', 'i')) as name_en,
         etl.blank(agency_raw) as agency_en
    from src.adp_book_project where book_edition = 'english'
   order by project_code, book_fy desc
), period as (
  select distinct on (b.project_code) b.project_code, p.starts, p.ends
    from src.adp_book_project b cross join lateral etl.adp_period(b.project_name_raw) p
   where p.ends is not null
   order by b.project_code, b.book_fy desc, (b.book_kind = 'RADP') desc
)
select c.code,
       (select min(g.id::text) from src.gov_projects g where g.fd_code = c.code and g.data_source = 'adp'
           and exists (select 1 from bld.member m where m.record_id = 'G-' || g.id)) as g_id,
       a.project_code is not null as in_adp_2026_27,
       coalesce(case when etl.blank(a.project_name_bn) ~ '[ঀ-৿]' then etl.blank(a.project_name_bn) end,
                case when etl.blank(pm.name_bn) ~ '[ঀ-৿]' then etl.blank(pm.name_bn) end,
                case when etl.blank(pm.name_en) ~ '[ঀ-৿]' then etl.blank(pm.name_en) end) as title_bn,
       coalesce(case when etl.blank(a.project_name_en) !~ '[ঀ-৿]' then etl.blank(a.project_name_en) end,
                eng.name_en,
                case when etl.blank(pm.name_en) !~ '[ঀ-৿]' then etl.blank(pm.name_en) end) as title_en,
       a.ministry_division, coalesce(etl.blank(a.implementing_agency), eng.agency_en) as agency,
       a.funding_source, a.allocation_total_taka, a.allocation_gob_taka, a.allocation_project_aid_taka,
       a.source_doc, a.source_page, a.updated_at,
       period.starts, period.ends
  from codes c
  left join src.adp_project_allocation a on a.project_code = c.code
  left join src.project_master pm on pm.code = c.code
  left join eng on eng.project_code = c.code
  left join period on period.project_code = c.code;
alter table bld.adp_code add primary key (code);
delete from bld.adp_code where g_id is null and title_bn is null and title_en is null;
-- (independent check of R1: the Election Commission's voting projects; 10_links.sql leaves their
-- gov_projects rows out the same way)
delete from bld.adp_code where etl.election_work(concat_ws(' ', title_bn, title_en));

-- (the implementing agency is the project's office, as for gov_projects)
insert into bld.x_record (record_id, kind, source_url, title_en, title_bn, ministry, organization, office_name,
                          funding_source, project_code, project_name, value_taka, value_kind, fiscal_year,
                          planned_start, planned_completion, status, detail, synced_at)
select 'A-' || c.code, 'adp_project',
       -- the ADP 2026-27 allocation book the figures were read from (independent check: every A-
       -- record had no source link); older books have no address in the copy
       case when etl.blank(c.source_doc) ~ '^https?://' then c.source_doc end,
       c.title_en, c.title_bn, c.ministry_division, c.agency, c.agency,
       c.funding_source, c.code, coalesce(c.title_bn, c.title_en),
       coalesce(c.allocation_total_taka, round(l.alloc_lakh * 100000)), 'allocation',
       case when c.allocation_total_taka is not null then '2026-27' else l.book_fy end,
       c.starts, c.ends,
       case when c.in_adp_2026_27 then 'in_adp_2026_27' else etl.blank(l.project_status) end,
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'Planning Commission ADP / RADP books',
         'in_adp_2026_27', c.in_adp_2026_27,
         'last_book', case when l.book_fy is not null then l.book_kind || ' ' || l.book_fy end,
         'approved_start', c.starts, 'approved_end', c.ends,
         'project_cost_taka', round(l.project_cost_lakh * 100000),
         'project_cost_aid_taka', round(l.project_cost_pa_lakh * 100000),
         'spent_to_date_taka', round(l.cum_exp_total_lakh * 100000),
         'spent_as_of', etl.blank(l.cum_exp_as_of),
         'government_taka_2026_27', c.allocation_gob_taka, 'project_aid_taka_2026_27', c.allocation_project_aid_taka,
         'allocations', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                                  'fiscal_year', y.fy, 'book', y.book, 'allocation_taka', y.taka, 'project_aid_taka', y.aid))
                                order by y.fy, y.book)
                           from (select b.book_fy as fy, b.book_kind as book, round(b.alloc_lakh * 100000) as taka,
                                        round(b.alloc_pa_lakh * 100000) as aid
                                   from src.adp_book_project b where b.project_code = c.code
                                 union all
                                 select '2026-27', 'ADP', c.allocation_total_taka, c.allocation_project_aid_taka
                                  where c.in_adp_2026_27) y),
         'allocation_book_file', c.source_doc, 'allocation_book_page', c.source_page
       )),
       c.updated_at
  from bld.adp_code c
  left join bld.adp_book_last l on l.project_code = c.code;

insert into bld.x_member
select 'A-' || c.code, 'adp_project', case when c.g_id is not null then 'G-' || c.g_id else 'A-' || c.code end,
       case when c.g_id is not null then 'adp_code' end
  from bld.adp_code c;

-- B. ECNEC approvals ------------------------------------------------------------------------------
-- Figures were read from the approval letters by OCR; one is used only when no gate of the reader
-- failed on it (cost_*, duration_*, agency_*: the figures are then in detail only, as read).
insert into bld.x_record (record_id, kind, source_url, title_bn, title_en, description, organization, office_name,
                          project_name, value_taka, value_kind, fiscal_year, published_at,
                          planned_start, planned_completion, status, detail, synced_at)
select 'E-' || a.record_id, 'ecnec_approval', coalesce(etl.blank(a.pdf_url), etl.blank(a.detail_url)),
       case when a.project_name ~ '[ঀ-৿]' then etl.blank(etl.html_text(a.project_name)) end,
       case when a.project_name !~ '[ঀ-৿]' then etl.blank(etl.html_text(a.project_name)) end,
       etl.blank(a.title),
       case when not coalesce(d.gate_failures && array['agency_clause_not_found', 'agency_no_closed_list_match'], false)
            then etl.blank(d.implementing_agency) end,
       case when not coalesce(d.gate_failures && array['agency_clause_not_found', 'agency_no_closed_list_match'], false)
            then etl.blank(d.implementing_agency) end,
       etl.blank(a.project_name),
       case when not exists (select 1 from unnest(coalesce(d.gate_failures, '{}')) g where g like 'cost%') then d.total_cost_taka end,
       case when d.total_cost_taka is not null and not exists (select 1 from unnest(coalesce(d.gate_failures, '{}')) g where g like 'cost%')
            then 'estimate' end,
       etl.fy(coalesce(d.meeting_date, a.published_date)),
       (coalesce(d.meeting_date, a.published_date)::timestamp) at time zone 'Asia/Dhaka',
       case when not exists (select 1 from unnest(coalesce(d.gate_failures, '{}')) g where g like 'duration%') then d.start_month end,
       case when not exists (select 1 from unnest(coalesce(d.gate_failures, '{}')) g where g like 'duration%')
            then (d.end_month + interval '1 month - 1 day')::date end,
       case when a.is_revision then 'approved_revision' else 'approved' end,
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'ECNEC approval (Planning Division)',
         'go_number', etl.blank(a.go_number), 'meeting_date', d.meeting_date, 'published_date', a.published_date,
         'is_revision', a.is_revision, 'revision_ordinal', a.revision_ordinal,
         'approved_cost_taka_as_read', d.total_cost_taka, 'government_taka_as_read', d.gob_taka,
         'project_aid_taka_as_read', d.project_aid_taka, 'own_fund_taka_as_read', d.own_fund_taka,
         'funder_as_read', etl.blank(d.funder_raw), 'start_month_as_read', d.start_month, 'end_month_as_read', d.end_month,
         'implementing_agency_as_read', etl.blank(d.implementing_agency),
         'figures_read_by_ocr', d.record_id is not null,
         'ocr_checks_failed', case when cardinality(d.gate_failures) > 0 then to_jsonb(d.gate_failures) end,
         'letter_pdf', etl.blank(a.pdf_url), 'letter_page', etl.blank(a.detail_url)
       )),
       a.fetched_at
  from src.ecnec_project_approval a
  left join src.ecnec_approval_detail d on d.record_id = a.record_id
 where not etl.election_work(concat_ws(' ', a.project_name, a.title));

-- the ADP project of the linked code (gov_projects first, then the A- record), else the first
-- approval of the same project (revisions of one project are one work)
insert into bld.x_member
with linked as (
  select distinct on (l.record_id) l.record_id,
         coalesce((select m.root_id from bld.x_member m where m.record_id = 'A-' || l.project_code),
                  (select 'G-' || min(g.id::text) from src.gov_projects g where g.fd_code = l.project_code and g.data_source = 'adp'
                     and exists (select 1 from bld.member m where m.record_id = 'G-' || g.id)
                   having count(*) > 0)) as root_id
    from src.ecnec_project_link l
   order by l.record_id, l.project_code
), named as (
  select a.record_id, a.published_date,
         public.dm_norm(regexp_replace(a.project_name, '\s*[\(\[]\s*[^()\[\]]*সংশোধিত\s*[\)\]]\s*$', '')) as key
    from src.ecnec_project_approval a
)
select 'E-' || n.record_id, 'ecnec_approval',
       coalesce(l.root_id,
                'E-' || (array_agg(n.record_id) over (partition by n.key order by n.published_date nulls last, n.record_id))[1]),
       case when l.root_id is not null then 'ecnec_code'
            when count(*) over (partition by n.key) > 1 then 'ecnec_revision' end
  from named n left join linked l on l.record_id = n.record_id;
-- (a name that normalises to nothing groups nothing)
update bld.x_member m set root_id = m.record_id, link = null
  from src.ecnec_project_approval a
 where m.record_id = 'E-' || a.record_id and m.link = 'ecnec_revision'
   and coalesce(public.dm_norm(a.project_name), '') = '';

-- C. World Bank award notices and contracts -------------------------------------------------------
insert into bld.x_record (record_id, kind, source_url, title_en, procurement_nature, procurement_method,
                          funding_source, development_partner, project_code, project_name, package_no,
                          value_taka, value_kind, fiscal_year, published_at, detail, synced_at)
select 'WN-' || n.notice_id, 'wb_award',
       'https://projects.worldbank.org/en/projects-operations/procurement-detail/' || n.notice_id,
       case when not etl.names_person(n.bid_description, n.procurement_method_code) then etl.clean_title(n.bid_description) end,
       etl.bank_nature(n.procurement_group), etl.blank(n.procurement_method_code),
       'World Bank', 'World Bank', etl.blank(n.project_id), etl.blank(n.project_name), etl.blank(n.bid_reference_no),
       case when n.currency = 'BDT' then n.signed_price end,
       case when n.currency = 'BDT' and n.signed_price is not null then 'contract' end,
       etl.fy(n.notice_date), (n.notice_date::timestamp) at time zone 'Asia/Dhaka',
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'World Bank contract award notice',
         'notice_id', n.notice_id, 'notice_date', n.notice_date, 'currency', etl.blank(n.currency),
         'signed_price', n.signed_price, 'bids_evaluated', n.n_evaluated, 'bids_rejected', n.n_rejected,
         -- (an award printed in another currency: its amount as printed, never converted)
         'amount_usd', case when n.currency = 'USD' then n.signed_price end,
         'amount_foreign', case when n.currency not in ('BDT', 'USD') then n.signed_price end,
         'amount_currency', case when n.currency not in ('BDT', 'USD') and n.signed_price is not null then n.currency end,
         'winners', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                              -- (the e-GP tenderer id of a winner whose name is withheld - an
                              -- individual - identifies that person on e-GP: not shown)
                              'name', etl.firm_name_shown(w.name),
                              'egp_tenderer_id', case when etl.firm_name_shown(w.name) is not null then w.egp_tenderer_id end,
                              'evaluated_price', w.evaluated_price, 'currency', etl.blank(w.currency))) order by w.ordinal)
                       from src.wb_award_winner w where w.notice_id = n.notice_id)
       )),
       n.fetched_at
  from src.wb_award_notice n
 where not etl.election_work(concat_ws(' ', n.bid_description, n.project_name));

create temporary table wb_pkg as
select lower(regexp_replace(ad.package_no, '[^A-Za-z0-9]+', '', 'g')) as k, c.tender_id,
       coalesce(c.signing_date, ad.signed_on) as signed_at, coalesce(ad.contract_value_taka, c.value_taka) as value_taka
  from src.egp_contracts c join src.egp_award_detail ad on ad.tender_id = c.tender_id
 where etl.blank(ad.package_no) is not null;
create index on wb_pkg (k);
analyze wb_pkg;

-- every e-GP contract DeshMap has, with what an award published elsewhere can be compared on:
-- signing and award days, value, package number (letters and digits) and title (lower case)
create temporary table egp_c as
select c.tender_id, coalesce(c.signing_date, ad.signed_on) as signed_at, ad.noa_on,
       coalesce(ad.contract_value_taka, c.value_taka) as value_taka,
       lower(regexp_replace(coalesce(ad.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) as k,
       lower(coalesce(etl.blank(ad.package_name), c.title)) as t,
       etl.pkg_key(ad.package_no) as pk, etl.award_firm_key(ad.supplier) as firm, etl.award_firm_key(c.contractor) as firm2
  from src.egp_contracts c left join src.egp_award_detail ad on ad.tender_id = c.tender_id
 where exists (select 1 from bld.egp_tender_root tr where tr.tender_id = c.tender_id);
create index on egp_c (signed_at);
create index on egp_c (round(value_taka));
analyze egp_c;

-- the e-GP tender each record is linked to, and how (detail.egp_tender_id on the page)
create table bld.x_egp_link (record_id text primary key, tender_id bigint not null, how text not null);

insert into bld.x_egp_link
with n as (
  select n.notice_id, n.notice_date, n.signed_price, n.currency,
         lower(regexp_replace(n.bid_reference_no, '[^A-Za-z0-9]+', '', 'g')) as k,
         (select min(m.tender_id) from src.tender_match m where m.source = 'wb' and m.source_key = n.notice_id) as matched
    from src.wb_award_notice n
), by_value as (
  -- Measured on the notices the warehouse matched (the answer key, 10 Dec 2026): of 1,064 notices
  -- with exactly one such contract, 1,063 point at the matched tender; by package number and date
  -- alone 1,028 of 1,071 (not used).
  select n.notice_id, min(p.tender_id) as tender_id
    from n join wb_pkg p on p.k = n.k and length(n.k) >= 4
     and p.signed_at between n.notice_date - 365 and n.notice_date + 120
     and n.currency = 'BDT' and abs(p.value_taka - n.signed_price) <= 0.01 * n.signed_price
   where n.matched is null
   group by n.notice_id having count(distinct p.tender_id) = 1
)
select 'WN-' || n.notice_id, coalesce(n.matched, v.tender_id),
       case when n.matched is not null then 'egp_tender_match' else 'egp_package_value' end
  from n left join by_value v using (notice_id)
 where coalesce(n.matched, v.tender_id) is not null
   and exists (select 1 from bld.egp_tender_root tr where tr.tender_id = coalesce(n.matched, v.tender_id));
insert into bld.x_member
select 'WN-' || n.notice_id, 'wb_award', coalesce(tr.root_id, 'WN-' || n.notice_id), l.how
  from src.wb_award_notice n
  left join bld.x_egp_link l on l.record_id = 'WN-' || n.notice_id
  left join bld.egp_tender_root tr on tr.tender_id = l.tender_id;

insert into bld.x_record (record_id, kind, source_key, source_url, title_en, procurement_nature,
                          procurement_method, funding_source, development_partner, project_code, project_name,
                          package_no, fiscal_year, signed_at, detail, synced_at)
select 'WC-' || c.contr_id, 'wb_contract', c.contr_id::bigint,
       'https://projects.worldbank.org/en/projects-operations/project-detail/' || c.project_id,
       -- (nor when it repeats the name of a supplier who is a person: etl.repeats_name)
       case when not etl.names_person(c.description, c.method)
             and not (etl.firm_name_shown(c.supplier_names, c.method) is null and etl.repeats_name(c.description, c.supplier_names))
            then etl.clean_title(c.description) end,
       etl.bank_nature(c.procurement_group), etl.blank(c.method),
       'World Bank', 'World Bank', etl.blank(c.project_id), etl.blank(c.project_name),
       -- (the Bank's contract reference repeats an individual's name - "PMU-S-286: <NAME>",
       -- "Panel of Experts Services (Dr. …)": only its code before the colon is shown, else none;
       -- third independent check of R1)
       case when not etl.names_person(c.contract_ref, c.method)
             and not (etl.firm_name_shown(c.supplier_names, c.method) is null and etl.repeats_name(c.contract_ref, c.supplier_names))
            then etl.blank(c.contract_ref)
            when c.contract_ref ~ '^[^:]*[0-9][^:]*:' then etl.blank(split_part(c.contract_ref, ':', 1)) end,
       etl.fy(c.signed_on), c.signed_on,
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'World Bank contract (prior review)',
         'contract_id', c.contr_id, 'amount_usd', c.amount_usd, 'supplier', etl.firm_name_shown(c.supplier_names, c.method),
         'supplier_country', etl.blank(c.supplier_countries), 'review_type', etl.blank(c.review_type),
         'no_objection_on', c.no_objection_on, 'sector', etl.blank(c.sector), 'bank_fiscal_year', c.fiscal_year
       )),
       c.loaded_at
  from src.wb_contract_award c
 where not etl.election_work(concat_ws(' ', c.description, c.project_name));

-- (a title that is not one - "Contract signed", "N/A" - is no title: etl.placeholder_title;
-- third independent check of R1)
update bld.x_record set title_en = null where title_en is not null and etl.placeholder_title(title_en);
update bld.x_record set description = null where description is not null and etl.placeholder_title(description);

insert into bld.x_member
with c as (
  select contr_id, project_id, lower(regexp_replace(contract_ref, '[^A-Za-z0-9]+', '', 'g')) as k from src.wb_contract_award
), n as (
  select notice_id, project_id, lower(regexp_replace(bid_reference_no, '[^A-Za-z0-9]+', '', 'g')) as k from src.wb_award_notice
), one as (
  -- the contract's reference names one notice of its project (a notice may cover several
  -- contracts, its lots)
  select c.contr_id, min(n.notice_id) as notice_id
    from c join n on n.project_id = c.project_id and n.k = c.k and length(c.k) >= 3
   group by c.contr_id having count(*) = 1
)
select 'WC-' || c.contr_id, 'wb_contract', coalesce(m.root_id, 'WC-' || c.contr_id),
       case when m.root_id is not null then 'wb_notice' end
  from c left join one using (contr_id)
  left join bld.x_member m on m.record_id = 'WN-' || one.notice_id;

-- A World Bank contract that is not in an e-GP work through its notice, but is an e-GP contract
-- (independent check of R1: WC-1621390 and C-645910, JAM/AF-50, both signed 7 Jan 2020, US$
-- 2,631,902 and Tk 223,172,103, were two works, one "completed", one "under way"): the one e-GP
-- contract signed the same day for 70 to 130 taka a dollar (the taka's range against the dollar
-- since the Bank's oldest contract here, 2006, with room for the day's rate) that is the same
-- package or the same contract by its words: the package numbers (letters and digits, at least
-- three) equal or one ending the other ("BMWSSP/W-13" and "BMWSSPWD-13" are not, "PIU/GAF-9" and
-- "e-TENDERPIU/GAF-9" are), or the titles alike (trigram similarity at least 0.8). Second
-- independent check of R1: by the same package number alone, 189 contracts of the same day,
-- title and value stayed works of their own (WC-1618526 beside C-596316). Measured on the
-- contracts already in an e-GP work through their notice (the answer key, 11 Dec 2026): 1,545 of
-- 1,548 point at that same tender (by package number alone 941 of 947 had).
create temporary table wc_egp as
with c as (
  select c.contr_id, m.root_id as was_root, c.signed_on, c.amount_usd,
         -- (the record's title: the description often starts with a package number, "BSTRONG/BADC/
         -- WD-40 & Construction of water pass …", which clean_title takes off)
         lower(regexp_replace(coalesce(c.contract_ref, ''), '[^A-Za-z0-9]+', '', 'g')) as k, lower(x.title_en) as t,
         etl.pkg_key(regexp_replace(c.contract_ref, ':.*$', '')) as pk,
         -- (the reference with a lot number after the package: "…/D/03-2" for e-GP's "…/D/03")
         case when c.contract_ref ~ '[-/]\s*[0-9]{1,2}\s*$'
              then lower(regexp_replace(regexp_replace(c.contract_ref, '[-/]\s*[0-9]{1,2}\s*$', ''), '[^A-Za-z0-9]+', '', 'g')) end as k_lot
    from src.wb_contract_award c join bld.x_member m on m.record_id = 'WC-' || c.contr_id
    join bld.x_record x on x.record_id = 'WC-' || c.contr_id
   where not exists (select 1 from bld.egp_tender_root tr where tr.root_id = m.root_id)
     and c.signed_on is not null and c.amount_usd > 0
)
-- (independent check of the stage-1 fixes, 11 Dec 2026: 22 contracts with one e-GP contract of
-- their package that day stayed works of their own - "EMCRP/WD-56" beside a lot of the same title,
-- "…/2024-25/W-01" and "…/2024-2025/W-01", "EMCRP/G-06a" and "EMCRP/G-06": the package by
-- etl.pkg_match too, and one contract of the package wins over others alike only by title)
, cand as (
  select c.contr_id, c.was_root, p.tender_id,
         (length(c.k) >= 3 and length(p.k) >= 3 and (p.k = c.k or p.k like '%' || c.k or c.k like '%' || p.k))
           or coalesce(etl.pkg_match(c.pk, p.pk), false)
           or (length(c.k_lot) >= 5 and c.k_lot = p.k and p.value_taka between band.lo * c.amount_usd and band.hi * c.amount_usd) as by_pkg
    from c join egp_c p on p.signed_at = c.signed_on
     and p.value_taka between 70 * c.amount_usd and 130 * c.amount_usd
    left join lateral etl.usd_taka_band(extract(year from c.signed_on)::int) band on true
   where (length(c.k) >= 3 and length(p.k) >= 3 and (p.k = c.k or p.k like '%' || c.k or c.k like '%' || p.k))
      or coalesce(etl.pkg_match(c.pk, p.pk), false)
      or (length(c.k_lot) >= 5 and c.k_lot = p.k and p.value_taka between band.lo * c.amount_usd and band.hi * c.amount_usd)
      or public.similarity(c.t, p.t) >= 0.8
)
select 'WC-' || contr_id as record_id, was_root,
       coalesce(min(tender_id) filter (where by_pkg), min(tender_id)) as tender_id
  from cand
 group by contr_id, was_root
having count(distinct tender_id) filter (where by_pkg) = 1
    or (count(distinct tender_id) filter (where by_pkg) = 0 and count(distinct tender_id) = 1);
insert into bld.x_egp_link select record_id, tender_id, 'egp_package_day_value' from wc_egp;
-- its notice (a work of its own) joins too, when its contracts that are e-GP contracts are in one
-- e-GP work; the notice's other contracts follow it (the loop at the end)
insert into bld.x_egp_link
select w.was_root, min(w.tender_id), 'egp_through_contract'
  from wc_egp w join bld.egp_tender_root tr using (tender_id)
 where w.was_root like 'WN-%'
 group by w.was_root having count(distinct tr.root_id) = 1;
update bld.x_member m set root_id = tr.root_id, link = l.how
  from bld.x_egp_link l join bld.egp_tender_root tr using (tender_id)
 where l.record_id = m.record_id and l.how in ('egp_package_day_value', 'egp_through_contract');

-- D. BPPA award reports and award notices ---------------------------------------------------------
insert into bld.x_record (record_id, kind, source_key, source_url, title_en, description, ministry, organization,
                          office_name, procurement_nature, procurement_method, funding_source, development_partner,
                          project_code, project_name, package_no, value_taka, value_kind, fiscal_year,
                          published_at, signed_at, planned_completion, n_bids, detail, synced_at)
select 'B-' || b.record_id, 'bppa_award', b.record_id, etl.blank(b.detail_url),
       -- (a letter or a person's name is not a title: etl.award_title, etl.names_person)
       -- (nor the consultant's own name, which BPPA prints as package name or description of an
       -- individual's contract: B-15772, B-9838; independent check of the stage-1 fixes)
       case when not etl.names_person(coalesce(etl.blank(b.package_name), b.contract_description), b.procurement_method)
            then coalesce(case when not (etl.firm_name_shown(b.supplier_name, b.procurement_method) is null and etl.repeats_name(b.package_name, b.supplier_name))
                               then etl.award_title(etl.strip_package(b.package_name, b.package_no)) end,
                          case when not (etl.firm_name_shown(b.supplier_name, b.procurement_method) is null and etl.repeats_name(b.contract_description, b.supplier_name))
                                and not etl.names_person(b.contract_description, b.procurement_method)
                               then etl.award_title(b.contract_description) end) end,
       case when not etl.letter_text(b.contract_description) and not etl.names_person(b.contract_description, b.procurement_method)
             and not (etl.firm_name_shown(b.supplier_name, b.procurement_method) is null and etl.repeats_name(b.contract_description, b.supplier_name))
            then etl.blank(b.contract_description) end,
       -- (pe_name is sometimes the official by name: etl.office_name_shown)
       etl.blank(b.ministry), etl.blank(b.agency), etl.office_name_shown(b.pe_name),
       etl.nature(b.award_for), etl.blank(b.procurement_method), etl.blank(b.budget_source),
       etl.blank(b.development_partner), nullif(etl.blank(b.project_code), 'Not applicable'), etl.blank(b.project_name),
       etl.blank(b.package_no),
       b.value_bdt, case when b.value_bdt is not null then 'contract' end,
       etl.fy(coalesce(etl.plausible_date(b.contract_signing_date), etl.plausible_date(b.noa_date))),
       (etl.plausible_date(b.noa_date)::timestamp) at time zone 'Asia/Dhaka', etl.plausible_date(b.contract_signing_date), etl.plausible_date(b.completion_date),
       b.tenders_received,
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'BPPA contract award report (Schedule 9)',
         'supplier', etl.firm_name_shown(b.supplier_name, b.procurement_method),
         'delivery_location', etl.blank(b.delivery_location), 'procuring_entity_code', etl.blank(b.pe_code),
         'procuring_entity_district', etl.blank(b.pe_district), 'invitation_ref', etl.blank(b.invitation_ref),
         'tendering_method', etl.blank(b.tendering_method), 'advertisement_date', etl.plausible_date(b.advertisement_date),
         'noa_date', etl.plausible_date(b.noa_date), 'tenders_sold', b.tenders_sold, 'tenders_received', b.tenders_received,
         'tenders_responsive', b.tenders_responsive, 'value_as_printed', b.value_amount,
         'currency', etl.blank(b.value_currency), 'egp_tender_id_printed', b.embedded_tender_id,
         -- an award printed in dollars or euros: the amount as printed, never converted
         'amount_usd', case when b.value_currency = 'USD' and b.value_bdt is null then b.value_amount end,
         'amount_foreign', case when b.value_currency not in ('BDT', 'USD') and b.value_bdt is null then b.value_amount end,
         'amount_currency', case when b.value_currency not in ('BDT', 'USD') and b.value_bdt is null and b.value_amount is not null then b.value_currency end,
         'reading_flags', case when cardinality(b.quality_flags) > 0 then to_jsonb(b.quality_flags) end
       )),
       b.fetched_at
  from src.bppa_contract_award b
 where not etl.election_work(concat_ws(' ', b.package_name, b.contract_description, b.project_name));

insert into bld.x_record (record_id, kind, source_key, source_url, title_en, ministry, organization, office_name,
                          package_no, value_taka, value_kind, fiscal_year, published_at, n_bids, detail, synced_at)
select 'BN-' || b.noa_id, 'bppa_noa', b.noa_id, etl.blank(b.file_url),
       -- (reference_description is often the whole letter - addressee, address, the signing
       -- official's mobile and email: etl.award_title takes a title out of it or none; a person's
       -- name is not a title)
       case when not etl.names_person(t.title, concat_ws(' ', b.title, b.reference_description)) then t.title end,
       etl.blank(b.ministry), etl.blank(b.agency), etl.office_name_shown(b.report_pe_name),
       coalesce(etl.blank(b.report_package_no), etl.blank(b.ref_no)),
       case when coalesce(b.accepted_price_currency, 'BDT') = 'BDT' then b.accepted_price_amount end,
       case when coalesce(b.accepted_price_currency, 'BDT') = 'BDT' and b.accepted_price_amount is not null then 'contract' end,
       etl.fy(coalesce(etl.plausible_date(b.report_noa_date), etl.plausible_date(b.publication_date))),
       (etl.plausible_date(b.publication_date)::timestamp) at time zone 'Asia/Dhaka', b.tenders_received,
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'BPPA website award notice',
         'winner', etl.firm_name_shown(coalesce(b.successful_tenderer, b.consultant_name), concat_ws(' ', b.title, b.reference_description)),
         'reference', etl.blank(b.ref_no),
         'reference_description', case when length(b.reference_description) <= 300 and not etl.letter_text(b.reference_description)
                                        and not etl.names_person(b.reference_description, b.title)
                                       then etl.blank(b.reference_description) end,
         'amount_usd', case when b.accepted_price_currency = 'USD' then b.accepted_price_amount end,
         'noa_date', etl.plausible_date(b.report_noa_date), 'published_on', etl.plausible_date(b.publication_date), 'form', etl.blank(b.form_code),
         'document_kind', etl.blank(b.text_class), 'letter_value_as_read', b.letter_value_amount,
         'accepted_price_currency', etl.blank(b.accepted_price_currency),
         'egp_tender_id_printed', b.embedded_tender_id
       )),
       coalesce(b.parsed_at, b.first_seen)
  from src.bppa_noa b
  cross join lateral (
    -- (a title that is only the package code, "PBSF-G-132", or a placeholder, "Invitation for
    -- Contract Signing": the reference's description is the title; independent check of the
    -- stage-1 fixes. A code with no description, or a description that is only a code, is no title)
    select case when tt ~ '^[A-Za-z0-9]+([/_.:-]+[A-Za-z0-9]+)+$' and tt ~ '[0-9]' then null else tt end as title from (
    select case when btrim(b.title) ~ '^[A-Za-z0-9]+([/_.:-]+[A-Za-z0-9]+)+$' and btrim(b.title) ~ '[0-9]'
                then etl.award_title(b.reference_description)
                when b.title ~* '^\s*(notification|notice)\s+of\s+award|^\s*noa\M' or etl.blank(b.title) is null
                  or etl.placeholder_title(b.title)
                then etl.award_title(b.reference_description)
                else etl.award_title(b.title) end as tt) z) t
 where not etl.election_work(concat_ws(' ', b.title, b.reference_description))
   -- (a notice that cancels an award is no work: BN-2374, "Cancellation of Notification of Award",
   -- was a work page headed "Food and relief supplies"; second independent check of the stage-1 fixes)
   and not etl.cancels_award(concat_ws(' . ', b.title, b.reference_description))
   and coalesce(etl.blank(b.reference_description),
                case when b.title !~* '^\s*(notification|notice)\s+of\s+award|^\s*noa\M' then etl.blank(b.title) end) is not null;
-- (an individual consultant's NOA titled by the post - "… Expert (Individual Consultant)" -
-- names a person as winner: etl.firm_name_shown is given the title as the method)
-- (a title that is not one - "Contract signed", "N/A" - is no title: etl.placeholder_title;
-- third independent check of R1)
update bld.x_record set title_en = null where title_en is not null and etl.placeholder_title(title_en);
update bld.x_record set description = null where description is not null and etl.placeholder_title(description);

insert into bld.x_egp_link
select x.record_id, coalesce(m.tender_id, (x.detail ->> 'egp_tender_id_printed')::bigint),
       case when m.tender_id is not null then 'egp_tender_match' else 'egp_tender_printed' end
  from bld.x_record x
  left join lateral (select min(m.tender_id) as tender_id from src.tender_match m
                      where m.source = case x.kind when 'bppa_award' then 'bppa:contract_award' else 'bppa:noa' end
                        and m.source_key = x.source_key::text) m on true
 where x.kind in ('bppa_award', 'bppa_noa')
   and exists (select 1 from bld.egp_tender_root tr
                where tr.tender_id = coalesce(m.tender_id, (x.detail ->> 'egp_tender_id_printed')::bigint));
insert into bld.x_member
select x.record_id, x.kind, coalesce(tr.root_id, x.record_id), l.how
  from bld.x_record x
  left join bld.x_egp_link l using (record_id)
  left join bld.egp_tender_root tr on tr.tender_id = l.tender_id
 where x.kind in ('bppa_award', 'bppa_noa');

-- E. AIIB contracts and AIIB / IsDB award notices -------------------------------------------------
insert into bld.x_record (record_id, kind, source_url, title_en, procurement_nature, procurement_method,
                          funding_source, development_partner, project_code, project_name, package_no, detail, synced_at)
select 'MC-' || replace(substr(c.row_key, 6), ':', '-'), 'aiib_contract', etl.blank(c.source_url),
       case when not etl.names_person(c.contract_description, c.procurement_method) then etl.clean_title(c.contract_description) end,
       etl.bank_nature(c.procurement_category), etl.blank(c.procurement_method),
       'AIIB', 'Asian Infrastructure Investment Bank (AIIB)', etl.blank(c.project_number), etl.blank(c.project_name),
       etl.blank(c.contract_number),
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'AIIB list of contracts financed in Bangladesh',
         'amount_usd', round(c.value_usd_million * 1000000, 2), 'year_reported', c.year_reported,
         'supplier', etl.firm_name_shown(c.supplier_name, c.procurement_method), 'supplier_origin', etl.blank(c.supplier_origin),
         'financing_type', etl.blank(c.financing_type), 'review_type', etl.blank(c.review_type),
         'contracts_in_line', c.n_contracts, 'sector', etl.blank(c.sector)
       )),
       c.loaded_at
  from src.mdb_contract c
 where c.row_key ~ '^aiib:[0-9a-f]{24}:[0-9]{1,3}$'
   and not etl.election_work(concat_ws(' ', c.contract_description, c.project_name));

insert into bld.x_record (record_id, kind, source_url, title_en, funding_source, development_partner, project_code,
                          project_name, package_no, value_taka, value_kind, fiscal_year, published_at, signed_at,
                          detail, synced_at)
select 'MN-' || replace(n.notice_key, ':', '-'), 'mdb_award', etl.blank(n.page_url),
       case when not etl.names_person(coalesce(etl.blank(n.description), n.project_name))
            then etl.clean_title(coalesce(etl.blank(n.description), n.project_name)) end, n.bank,
       case n.bank when 'AIIB' then 'Asian Infrastructure Investment Bank (AIIB)' when 'IsDB' then 'Islamic Development Bank (IsDB)' else n.bank end,
       etl.blank(n.project_code), etl.blank(n.project_name), etl.blank(n.contract_ref),
       case when n.contract_currency = 'BDT' then n.contract_price end,
       case when n.contract_currency = 'BDT' and n.contract_price is not null then 'contract' end,
       etl.fy(coalesce(n.signing_date, n.notice_date)), (n.notice_date::timestamp) at time zone 'Asia/Dhaka', n.signing_date,
       jsonb_strip_nulls(jsonb_build_object(
         'source', n.bank || ' contract award notice', 'notice_type', etl.blank(n.notice_type),
         'contract_price', n.contract_price, 'currency', etl.blank(n.contract_currency),
         'amount_usd', case when n.contract_currency = 'USD' then n.contract_price end,
         'contractor', etl.firm_name_shown(n.contractor_name), 'contractor_country', etl.blank(n.contractor_country),
         'sector', etl.blank(n.sector), 'bidders', n.n_bidders, 'documents_read', etl.blank(n.parse_status)
       )),
       n.fetched_at
  from src.mdb_award_notice n
 where n.notice_key ~ '^(aiib:[0-9a-f]{24}|isdb:[0-9]{1,8})$'
   and not etl.election_work(concat_ws(' ', n.description, n.project_name));

-- (a title that is not one - "Contract signed", "N/A" - is no title: etl.placeholder_title;
-- third independent check of R1)
update bld.x_record set title_en = null where title_en is not null and etl.placeholder_title(title_en);
update bld.x_record set description = null where description is not null and etl.placeholder_title(description);
-- (World Bank notices that withheld an individual's name print an empty winner: no empty winner
-- objects in detail)
update bld.x_record x set detail = jsonb_strip_nulls(x.detail - 'winners' || jsonb_build_object('winners',
         (select jsonb_agg(w order by o) from jsonb_array_elements(x.detail -> 'winners') with ordinality e(w, o) where w <> '{}'::jsonb)))
 where jsonb_typeof(x.detail -> 'winners') = 'array'
   and exists (select 1 from jsonb_array_elements(x.detail -> 'winners') w where w = '{}'::jsonb);

insert into bld.x_member
select x.record_id, x.kind, coalesce(bm.root_id, x.record_id), case when bm.root_id is not null then 'bppa_report' end
  from bld.x_record x
  left join lateral (
    select min(l.target_key) as target_key from src.mdb_award_link l
     where l.tier = 'link' and l.target_table = 'bppa_contract_award'
       and ((x.kind = 'aiib_contract' and l.source_table = 'mdb_contract' and replace(substr(l.source_key, 6), ':', '-') = substr(x.record_id, 4))
            or (x.kind = 'mdb_award' and l.source_table = 'mdb_award_notice' and replace(l.source_key, ':', '-') = substr(x.record_id, 4)))
    having count(distinct l.target_key) = 1) l on true
  left join bld.x_member bm on bm.record_id = 'B-' || l.target_key
 where x.kind in ('aiib_contract', 'mdb_award');

-- An AIIB contract that is a work of its own but is an e-GP contract (independent check of R1:
-- MC-8a043d86…-1, BMWSSP-WD-13, US$ 2,221,122, and C-596316, Tk 188,351,142, the same title):
-- the one e-GP contract with the same package number (at least four letters and digits), signed
-- in the year AIIB reports it, for 70 to 130 taka a dollar. AIIB prints no signing day. Measured
-- 11 Dec 2026: the 2 contracts in an e-GP work through a BPPA report point at that same tender;
-- 100 contracts of their own join an e-GP work (1 more has two candidates and stays).
insert into bld.x_egp_link
select x.record_id, min(p.tender_id), 'egp_package_year_value'
  from bld.x_record x
  join bld.x_member m on m.record_id = x.record_id and m.root_id = m.record_id
  join src.mdb_contract c on 'MC-' || replace(substr(c.row_key, 6), ':', '-') = x.record_id
  join wb_pkg p on p.k = lower(regexp_replace(c.contract_number, '[^A-Za-z0-9]+', '', 'g'))
   and length(p.k) >= 4 and extract(year from p.signed_at) = c.year_reported
   and p.value_taka between 70 * c.value_usd_million * 1e6 and 130 * c.value_usd_million * 1e6
 where x.kind = 'aiib_contract'
   and exists (select 1 from bld.egp_tender_root tr where tr.tender_id = p.tender_id)
 group by x.record_id having count(distinct p.tender_id) = 1;
update bld.x_member m set root_id = tr.root_id, link = l.how
  from bld.x_egp_link l join bld.egp_tender_root tr using (tender_id)
 where l.record_id = m.record_id and l.how = 'egp_package_year_value';

-- Awards in taka that are works of their own but are an e-GP contract (second independent check
-- of R1: B-15087 and C-118104, the same package "e-GP/04/OTM/SUPP/EE/Sat/RHD/2025-2026", the same
-- day and value, were two works; C-597976, B-11611 and WC-1622302 were three): a World Bank award
-- notice, a BPPA report or a BPPA notice whose value is an e-GP contract's to the taka, signed or
-- awarded within three days of it (a World Bank notice: the contract signed within a year before
-- the notice or 120 days after it, as above) with the same package (as for World Bank contracts)
-- or the same words (trigram similarity at least 0.6), or on any day with alike titles (0.8: the
-- Bank publishes some notices years after signing); one such contract only. Measured on the
-- records the warehouse matched (the answer key, 11 Dec 2026): BPPA reports 479 of 479, BPPA
-- notices 80 of 80, World Bank notices 1,521 of 1,521 point at the matched tender.
create temporary table taka_egp as
with x as (
  select x.record_id, x.kind, x.value_taka as v, lower(x.title_en) as t,
         lower(regexp_replace(coalesce(x.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) as k,
         coalesce(x.signed_at, (x.detail ->> 'noa_date')::date) as d1, (x.published_at at time zone 'Asia/Dhaka')::date as d2,
         (x.detail ->> 'noa_date')::date as noa
    from bld.x_record x join bld.x_member m on m.record_id = x.record_id and m.root_id = m.record_id
   where x.kind in ('wb_award', 'bppa_award', 'bppa_noa') and x.value_taka >= 10000
)
select x.record_id, min(p.tender_id) as tender_id
  from x join egp_c p on round(p.value_taka) = round(x.v)
 where ((case when x.kind = 'wb_award' then p.signed_at between x.d2 - 365 and x.d2 + 120
              else least(abs(p.signed_at - x.d1), abs(p.signed_at - x.d2), abs(p.noa_on - x.noa), abs(p.noa_on - x.d1)) <= 3 end)
        and ((length(x.k) >= 3 and length(p.k) >= 3 and (p.k = x.k or p.k like '%' || x.k or x.k like '%' || p.k))
             or public.similarity(x.t, p.t) >= 0.6))
    or public.similarity(x.t, p.t) >= 0.8
 group by x.record_id having count(distinct p.tender_id) = 1;
insert into bld.x_egp_link select record_id, tender_id, 'egp_value_words' from taka_egp;
update bld.x_member m set root_id = tr.root_id, link = l.how
  from bld.x_egp_link l join bld.egp_tender_root tr using (tender_id)
 where l.record_id = m.record_id and l.how = 'egp_value_words';
-- (a World Bank contract whose notice joined here follows it: the loop at the end. A BPPA notice
-- and a BPPA report of their own with the same title, office and winner are not joined: on the
-- pairs both in e-GP works such a rule pointed at the same work 99 times in 110 - one firm wins
-- several lots of one office; with the same value to the taka, 38 of 38, and that joins 5.)
create temporary table bn_b as
select bn.record_id, min(mb.root_id) as root_id
  from bld.x_record bn
  join bld.x_member mbn on mbn.record_id = bn.record_id and mbn.root_id = bn.record_id
  join bld.x_record b on b.kind = 'bppa_award' and b.organization = bn.organization and round(b.value_taka) = round(bn.value_taka)
   and public.similarity(lower(b.title_en), lower(bn.title_en)) >= 0.8
  join bld.x_member mb on mb.record_id = b.record_id
 where bn.kind = 'bppa_noa' and bn.value_taka is not null
 group by bn.record_id having count(distinct mb.root_id) = 1;
update bld.x_member m set root_id = j.root_id, link = 'bppa_report_value'
  from bn_b j where m.record_id = j.record_id and j.root_id <> j.record_id;

-- Third independent check of R1 (11 Dec 2026) ---------------------------------------------------
-- The winner each award names, as the source prints it (compared, never shown: a person's name
-- stays out of every page, etl.firm_name_shown), and each award's package key (etl.pkg_key).
create temporary table x_win as
-- (a joint venture's partners, each a winner of the notice, in the order printed: "KABIR TRADERS",
-- "OCEAN ENTERPRISE" is e-GP's "Kabir Traders & Ocean Enterprise JV")
select 'WN-' || w.notice_id as record_id, etl.award_firm_key(string_agg(w.name, ' ' order by w.ordinal)) as firm
  from src.wb_award_winner w group by w.notice_id
union all select 'WC-' || contr_id, etl.award_firm_key(supplier_names) from src.wb_contract_award
union all select 'B-' || record_id, etl.award_firm_key(supplier_name) from src.bppa_contract_award
union all select 'BN-' || noa_id, etl.award_firm_key(coalesce(successful_tenderer, consultant_name)) from src.bppa_noa
union all select 'MC-' || replace(substr(row_key, 6), ':', '-'), etl.award_firm_key(supplier_name) from src.mdb_contract where row_key ~ '^aiib:'
union all select 'MN-' || replace(notice_key, ':', '-'), etl.award_firm_key(contractor_name) from src.mdb_award_notice;
delete from x_win where firm is null or firm ~ '^(individualconsultants?|consultants?|individual)';
create index on x_win (record_id);

-- (a record joined to a record joined elsewhere takes that one's root, as at the end of this step)
do $$
declare n int;
begin
  for i in 1..4 loop
    update bld.x_member m set root_id = r.root_id from bld.x_member r
     where m.root_id = r.record_id and r.root_id <> r.record_id and m.record_id <> r.record_id;
    get diagnostics n = row_count;
    exit when n = 0;
  end loop;
end $$;

create temporary table x_aw as
select x.record_id, x.kind, m.root_id, x.value_taka as v, (x.detail ->> 'amount_usd')::numeric as usd,
       x.signed_at, lower(coalesce(x.title_en, '')) as t, etl.pkg_key(x.package_no) as k, w.firm,
       x.project_code, x.published_at, lower(regexp_replace(coalesce(x.detail ->> 'delivery_location', ''), '[^A-Za-z]+', '', 'g')) as loc,
       -- (BPPA's invitation reference without its date, letters and digits: lots of one tender
       -- carry refs of their own, "…2022-39" and "…2022-40", copies of one report the same ref)
       etl.ref_key(x.detail ->> 'invitation_ref') as iref,
       lower(regexp_replace(coalesce(x.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) as pkg,
       -- (an R1 work: its root is an R1 record, not an e-GP contract, a project or a council work)
       exists (select 1 from bld.x_member r where r.record_id = m.root_id and r.root_id = r.record_id) as r1_root
  from bld.x_record x join bld.x_member m using (record_id)
  left join x_win w using (record_id)
 where etl.kind_family(x.kind) = 'award';
create index on x_aw (k); create index on x_aw (round(v)); create index on x_aw (signed_at);
analyze x_aw;

-- An award in taka of its own that is an e-GP contract by its value to the paisa and its winner
-- (third independent check of R1: WN-OP00146081 and C-725233, package MGSP/PBG/PAT/2018-19/W-07,
-- Tk 1,27,38,857.84, one winner, the notice published 32 months after signing; the rule above
-- needs the date window or alike titles): the one e-GP contract with that value to the paisa,
-- the same winner (etl.firm_match), and either paisa in the value (a whole-taka value is too
-- common) with package and title not plainly another contract (different package keys and
-- trigram similarity under 0.2), or the same package (etl.pkg_match) or alike titles (0.6).
-- e-GP prints values to a tenth of a paisa (Tk 129,959,184.079) and the World Bank cuts them to the
-- paisa (.07): either reading of the paisa matches (second independent check of the stage-1 fixes,
-- 12 Dec 2026). Two awards of one kind that claim one e-GP contract cannot both be it: the one whose
-- package reads clearly closer to the contract's (trigram similarity of the keys, 0.2 or more apart)
-- keeps it - the Khulna hospital notice KHUL/WB-AIIB/WD-8/B-C had taken the Sirajganj/Natore
-- contract PABN/WB-AIIB/WD-6/B-RETENDERED (equal after rounding), whose own notice
-- PABN/WB-AIIB/WD-6/B-C stayed a work of its own.
create temporary table paisa_egp as
with e as (
  select p.tender_id, v.v2, p.pk as k, p.t, p.firm, p.firm2
    from egp_c p
   cross join lateral (select round(p.value_taka, 2) as v2 union select trunc(p.value_taka, 2)) v
   where p.value_taka >= 10000
), uniq as (
  select v2 from e group by v2 having count(distinct tender_id) = 1
), m as (
  select x.record_id, x.kind, min(e.tender_id) as tender_id, max(coalesce(public.similarity(x.k, e.k), 0)) as ksim
    from x_aw x
    join e on e.v2 = round(x.v, 2)
    join uniq u on u.v2 = e.v2
   where x.root_id = x.record_id and x.r1_root and x.kind in ('wb_award', 'bppa_award', 'bppa_noa', 'mdb_award') and x.v >= 10000
     -- (e-GP prints the winner twice, on the award page and in the contract list, not always alike)
     and (etl.firm_match(x.firm, e.firm) or etl.firm_match(x.firm, e.firm2))
     and ((x.v <> round(x.v) and not (etl.pkg_match(x.k, e.k) is false and public.similarity(x.t, e.t) < 0.2))
          or etl.pkg_match(x.k, e.k) or public.similarity(x.t, e.t) >= 0.6)
   group by x.record_id, x.kind having count(distinct e.tender_id) = 1
)
select m.record_id, m.tender_id from m
 where not exists (select 1 from m o where o.tender_id = m.tender_id and o.kind = m.kind and o.record_id <> m.record_id
                     and o.ksim >= m.ksim + 0.2);
insert into bld.x_egp_link select record_id, tender_id, 'egp_paisa_winner' from paisa_egp
  on conflict (record_id) do nothing;
update bld.x_member m set root_id = tr.root_id, link = l.how
  from bld.x_egp_link l join bld.egp_tender_root tr using (tender_id)
 where l.record_id = m.record_id and l.how = 'egp_paisa_winner';
update x_aw a set root_id = m.root_id, r1_root = false
  from bld.x_member m where m.record_id = a.record_id and a.record_id in (select record_id from paisa_egp);
-- (the records that followed a joined record follow it: the loop at the end)
update x_aw a set root_id = p.tender_root, r1_root = false
  from (select m.record_id, tr.root_id as tender_root from paisa_egp pe
          join bld.egp_tender_root tr using (tender_id) join bld.x_member m on m.root_id = pe.record_id) p
 where a.record_id = p.record_id;

-- One award published by two sources, or twice by one (third independent check of R1: about 600
-- second works). Each pair below is one contract; each side must have one candidate work only.
-- In three rounds: first a notice, contract or report one source published twice, then the World
-- Bank's notice and its contract, then, with those copies one work, the pairs between sources - so
-- that "one candidate work on each side" counts a notice and its contract once (independent check
-- of the stage-1 fixes, 11 Dec 2026: AIIB's "PACKAGE GD-2" beside the Bank's notice and contract
-- of it, two candidates, stayed a work of its own).
-- Round 1:
--   wb_contract_twice  two World Bank contracts of one package key, signing day and dollars (to
--                      the cent) - WC-1264387 and WC-1324355, S-15
--   wb_notice_twice    two World Bank notices of one package key, value and winner (or alike
--                      titles, 0.8) - the road notice RUTDP/GUR/2024-25/W-01 published three times
--   bppa_report_twice  two BPPA reports of one package key, value and winner, delivered to the
--                      same place - B-10013 and B-9986 (not B-12260 / B-12261, one supply of pills
--                      to Rangpur and one to Mymensingh: lots of one national tender)
-- Round 2:
--   wb_award_contract  a World Bank notice and a World Bank contract of one project: one package
--                      (etl.pkg_match), the same dollars to the cent, or the notice's taka for the
--                      contract's dollars within the year's rate (etl.usd_taka_band), and the same
--                      winner or alike titles (0.6) - the contract's reference names a notice only
--                      now and then ("GD-13 Microbus Hiring", Tk 88.75 lakh and US$ 72,567.46)
-- Round 3:
--   bppa_wb_contract   a BPPA report and a World Bank contract: one package (etl.pkg_match), signed
--                      the same day, the taka for the dollars within the year's rate
--                      (etl.usd_taka_band), or the same dollars to the cent when BPPA prints dollars
--                      - B-10000 and WC-1570146, CPTU/S-15, 83.8 Tk/US$; B-13887 and WC-1841751,
--                      EDGE-G1A, US$ 4,698,287.11
--   bppa_wb_notice     a BPPA report and a World Bank notice in taka: the same value to the taka
--                      and one package, or packages that do not differ with alike titles (0.6) or
--                      the same winner, or (Tk 1 lakh or more) alike titles (0.8) whatever the
--                      packages - B-10043 and WN-OP00063490, BEZA WD-1211; or, BPPA printing
--                      dollars, the same dollars to the cent and one package
--   aiib_wb            an AIIB contract and a World Bank notice or contract (co-financed): one
--                      package of four or more letters and digits, and alike titles (0.6) or the
--                      same dollars within 1% - MC-4080a1bb…-1 and WN-OP00347548, BMWSSP W-53B;
--                      or a package of three ("PACKAGE GD-2" is "gd2") and the same dollars to the
--                      cent
create temporary table x_pair (a text, b text, how text, round int);
create temporary table x_pair_all (a text, b text, how text, round int);
create temporary table x_joined (round int, works_joined int, left_apart int);

-- the pairs of x_pair (one round) joined into works: one candidate work on each side, then each
-- group of works takes the work of an e-GP contract, a project or a council work when it has one
-- (never two of them: such a group is left as it is), else the record that keeps a work's address
-- (etl.kind_rank)
create procedure pg_temp.x_join_pairs(rnd int) language plpgsql as $proc$
declare n int;
begin
  -- one candidate work on each side, per rule (lots of one package signed the same day stay apart);
  -- a notice or report published three times has two copies, both the same award
  delete from x_pair p
   using (select p.a, p.how from x_pair p join x_aw b on b.record_id = p.b
           where p.how not like '%twice' group by p.a, p.how, b.kind having count(distinct b.root_id) > 1) d
   where p.a = d.a and p.how = d.how;
  delete from x_pair p
   using (select p.b, p.how from x_pair p join x_aw a on a.record_id = p.a
           where p.how not like '%twice' group by p.b, p.how having count(distinct a.root_id) > 1) d
   where p.b = d.b and p.how = d.how;
  insert into x_pair_all select * from x_pair;

  drop table if exists x_edge, x_node, x_group;
  create temporary table x_edge as
  select distinct a.root_id as ra, b.root_id as rb, p.how
    from x_pair p join x_aw a on a.record_id = p.a join x_aw b on b.record_id = p.b
   where a.root_id <> b.root_id and (a.r1_root or b.r1_root);
  create temporary table x_node as
  select r as root_id, min(r) as lab,
         (case when exists (select 1 from bld.x_member m where m.record_id = r and m.root_id = r) then '1' else '0' end)
         || lpad(coalesce((select etl.kind_rank(m.kind) from bld.member m where m.record_id = r limit 1),
                          (select etl.kind_rank(m.kind) from bld.x_member m where m.record_id = r), 20)::text, 2, '0') || r as key
    from (select ra as r from x_edge union select rb from x_edge) n group by r;
  update x_node set lab = key;
  for i in 1..20 loop
    update x_node x set lab = y.lab
      from (select e.ra as r, min(o.lab) as lab from x_edge e join x_node o on o.root_id = e.rb group by e.ra
            union all select e.rb, min(o.lab) from x_edge e join x_node o on o.root_id = e.ra group by e.rb) y
     where y.r = x.root_id and y.lab < x.lab;
    get diagnostics n = row_count;
    exit when n = 0;
  end loop;
  create temporary table x_group as
  select n.root_id, substr(n.lab, 4) as to_root, n.key like '1%' as r1_root,
         (select how from x_edge e where n.root_id in (e.ra, e.rb) order by how limit 1) as how
    from x_node n
   where (select count(*) from x_node o where o.lab = n.lab and o.key like '0%') <= 1;
  update bld.x_member m set root_id = g.to_root
    from x_group g where m.root_id = g.root_id and g.r1_root and g.to_root <> g.root_id;
  update bld.x_member m set link = g.how
    from x_group g where m.record_id = g.root_id and g.r1_root and g.to_root <> g.root_id;
  insert into x_joined
  select rnd, count(*),
         (select count(*) from x_node o where o.key like '0%'
            and (select count(*) from x_node p where p.lab = o.lab and p.key like '0%') > 1)
    from x_group where r1_root and to_root <> root_id;

  -- the next round sees these works as one
  update x_aw a set root_id = m.root_id from bld.x_member m where m.record_id = a.record_id and a.root_id <> m.root_id;
  update x_aw a set r1_root = exists (select 1 from bld.x_member r where r.record_id = a.root_id and r.root_id = r.record_id);
  truncate x_pair;
end $proc$;

-- round 1: a notice, contract or report published twice
insert into x_pair
select a.record_id, b.record_id, 'wb_contract_twice', 1
  from x_aw a join x_aw b on b.kind = 'wb_contract' and b.k = a.k and b.signed_at = a.signed_at and b.record_id > a.record_id
 where a.kind = 'wb_contract' and a.usd > 0 and round(a.usd, 2) = round(b.usd, 2)
   -- (the same firm, or the same title: "Research Analyst-4" and "Research Analyst-5", two
   -- individuals hired the same day for the same fee, are two)
   and (etl.firm_match(a.firm, b.firm) or (a.t <> '' and a.t = b.t))
union all
select a.record_id, b.record_id, 'wb_notice_twice', 1
  from x_aw a join x_aw b on b.kind = 'wb_award' and b.k = a.k and b.record_id > a.record_id
 where a.kind = 'wb_award'
   and (round(a.v) = round(b.v) or round(a.usd, 2) = round(b.usd, 2))
   and (etl.firm_match(a.firm, b.firm) or public.similarity(a.t, b.t) >= 0.8)
union all
-- (second independent check of the stage-1 fixes, 12 Dec 2026: a delivery place printed on one copy
-- only is not another place - B-9626 / B-9630, one jeep - and a short package, "S-1", has no key,
-- so such copies are joined by the invitation reference and the package as printed; lots are told
-- apart by their references, "-39" / "-40", and a copy giving the office's district as delivery
-- place has the same reference, day and title)
select a.record_id, b.record_id, 'bppa_report_twice', 1
  from x_aw a join x_aw b on b.kind = 'bppa_award' and b.record_id > a.record_id
   and (b.k = a.k or (a.k is null and b.k is null and a.iref is not null and b.iref = a.iref and a.pkg <> '' and b.pkg = a.pkg))
 where a.kind = 'bppa_award' and round(a.v) = round(b.v) and a.v >= 10000
   and not coalesce(a.iref <> b.iref, false)
   and (etl.firm_match(a.firm, b.firm)
        or (a.iref = b.iref and a.signed_at = b.signed_at and public.similarity(a.t, b.t) >= 0.8 and public.similarity(a.firm, b.firm) >= 0.5))
   and (a.loc = b.loc or a.loc = '' or b.loc = ''
        or (a.iref = b.iref and a.signed_at = b.signed_at and public.similarity(a.t, b.t) >= 0.8))
union all
-- (one invitation reference, the same value to the paisa - a value with paisa - and the same or an
-- alike winner, whatever the two print as package: "NA" and none, "…/SASK/…" and "…/SATK/…", "Lot
-- No. 15(a)" in the title or the package; second check of the stage-1 fixes, B-13285 / B-13437)
select a.record_id, b.record_id, 'bppa_report_twice', 1
  from x_aw a join x_aw b on b.kind = 'bppa_award' and b.iref = a.iref and b.record_id > a.record_id
 where a.kind = 'bppa_award' and a.iref is not null and a.v >= 100000 and a.v <> round(a.v) and round(a.v, 2) = round(b.v, 2)
   and (etl.firm_match(a.firm, b.firm) or public.similarity(a.firm, b.firm) >= 0.5)
   and (a.t = '' or b.t = '' or public.similarity(a.t, b.t) >= 0.6)
union all
-- (an individual's report, no firm printed, twice: one value to the taka, one package, alike titles)
select a.record_id, b.record_id, 'bppa_report_twice', 1
  from x_aw a join x_aw b on b.kind = 'bppa_award' and b.record_id > a.record_id
   and (b.k = a.k or (a.k is null and b.k is null and a.iref is not null and b.iref = a.iref and a.pkg <> '' and b.pkg = a.pkg))
 where a.kind = 'bppa_award' and round(a.v) = round(b.v) and a.v >= 10000 and a.firm is null and b.firm is null
   and not coalesce(a.iref <> b.iref, false)
   and public.similarity(a.t, b.t) >= 0.6 and (a.loc = b.loc or a.loc = '' or b.loc = '') and a.signed_at is not distinct from b.signed_at;
call pg_temp.x_join_pairs(1);

-- round 2: the World Bank's notice and its contract
insert into x_pair
select a.record_id, b.record_id, 'wb_award_contract', 2
  from x_aw a join x_aw b on b.kind = 'wb_contract' and b.project_code = a.project_code
  left join lateral etl.usd_taka_band(extract(year from b.signed_at)::int) band on true
 where a.kind = 'wb_award' and a.project_code is not null and etl.pkg_match(a.k, b.k)
   and ((a.usd > 0 and round(a.usd, 2) = round(b.usd, 2))
        or (b.usd > 0 and a.v between band.lo * b.usd and band.hi * b.usd))
   and (etl.firm_match(a.firm, b.firm) or public.similarity(a.t, b.t) >= 0.6);
call pg_temp.x_join_pairs(2);

-- round 3: between sources
insert into x_pair
select a.record_id, b.record_id, 'bppa_wb_contract', 3
  from x_aw a join x_aw b on b.kind = 'wb_contract' and b.signed_at = a.signed_at
  cross join lateral etl.usd_taka_band(extract(year from a.signed_at)::int) band
 where a.kind = 'bppa_award' and a.signed_at is not null and etl.pkg_match(a.k, b.k)
   and b.usd > 0 and (a.v between band.lo * b.usd and band.hi * b.usd or round(a.usd, 2) = round(b.usd, 2))
union all
-- (BPPA printing dollars: the same dollars to the cent on the same day and the same winner or an
-- alike title, whatever the two print as package - "URP-DNCC/G-2.11-2" and "URP-DNCC/G-2-11-1-2")
select a.record_id, b.record_id, 'bppa_wb_contract', 3
  from x_aw a join x_aw b on b.kind = 'wb_contract' and b.signed_at = a.signed_at and round(b.usd, 2) = round(a.usd, 2)
 where a.kind = 'bppa_award' and a.usd >= 1000 and etl.pkg_match(a.k, b.k) is not true
   and (etl.firm_match(a.firm, b.firm) or public.similarity(a.t, b.t) >= 0.6)
union all
select a.record_id, b.record_id, 'bppa_wb_notice', 3
  from x_aw a join x_aw b on b.kind = 'wb_award' and round(b.v) = round(a.v)
 where a.kind = 'bppa_award' and a.v >= 10000
   and (etl.pkg_match(a.k, b.k)
        or (etl.pkg_match(a.k, b.k) is not false
            and (public.similarity(a.t, b.t) >= 0.6 or etl.firm_match(a.firm, b.firm)))
        -- (the two print their own package numbers, "NCS-2 (Re-tender)" and "HEAT/S-1": the same
        -- value to the taka and alike titles, as for e-GP)
        or (a.v >= 100000 and public.similarity(a.t, b.t) >= 0.8))
union all
select a.record_id, b.record_id, 'bppa_wb_notice', 3
  from x_aw a join x_aw b on b.kind = 'wb_award' and round(b.usd, 2) = round(a.usd, 2)
 where a.kind = 'bppa_award' and a.usd >= 1000 and etl.pkg_match(a.k, b.k)
union all
select a.record_id, b.record_id, 'aiib_wb', 3
  from x_aw a join x_aw b on b.kind in ('wb_award', 'wb_contract') and length(b.k) >= 3
 where a.kind = 'aiib_contract' and length(a.k) >= 3 and etl.pkg_match(a.k, b.k)
   and ((length(a.k) >= 4 and length(b.k) >= 4
         and (public.similarity(a.t, b.t) >= 0.6 or (a.usd > 0 and b.usd > 0 and abs(a.usd - b.usd) <= 0.01 * a.usd)))
        or (a.usd > 0 and round(a.usd, 2) = round(b.usd, 2)))
union all
-- (the same dollars to the cent and alike titles, whatever the packages: AIIB's
-- "CA-01/SD9/DSIP/2020" is the Bank's "SD9")
select a.record_id, b.record_id, 'aiib_wb', 3
  from x_aw a join x_aw b on b.kind in ('wb_award', 'wb_contract') and round(b.usd, 2) = round(a.usd, 2)
 where a.kind = 'aiib_contract' and a.usd >= 1000 and etl.pkg_match(a.k, b.k) is not true
   and public.similarity(a.t, b.t) >= 0.6;
call pg_temp.x_join_pairs(3);

\echo one award, two sources (third independent check of R1, and the check of its fixes): pairs per rule, works joined
select round, how, count(*) as pairs from x_pair_all group by 1, 2 order by 1, 2;
select * from x_joined order by round;

-- F. ERD aid projects (AIMS) ----------------------------------------------------------------------
-- Only projects a government agency executes (the others are NGO or development-partner projects,
-- not government works), and none about elections (CLAUDE.md).
insert into bld.x_record (record_id, kind, source_key, source_url, title_en, description, funding_source,
                          development_partner, project_code, planned_start, planned_completion, status, detail, synced_at)
select 'ER-' || a.aims_id, 'aid_project', a.aims_id, etl.blank(a.url), etl.clean_title(a.title),
       etl.blank(a.description), etl.blank(a.donors), etl.blank(a.managing_dp), etl.blank(a.project_no),
       p.starts, p.ends, etl.blank(a.status),
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'ERD Aid Information Management System (AIMS)',
         'project_cost_usd', a.project_cost_usd, 'commitment_usd', a.total_commitment_usd,
         'disbursed_usd', a.total_disbursement_usd, 'donors', etl.blank(a.donors),
         'executing_agencies', etl.blank(a.executing_agencies), 'districts_as_printed', etl.blank(a.districts),
         'period_as_printed', etl.blank(a.period_text), 'iati_identifier', etl.blank(a.iati_identifier),
         'sectors', a.sectors
       )),
       a.loaded_at
  from src.aims_project a
  cross join lateral etl.aims_period(a.period_text) p
 where a.executing_agencies ~ 'Government'
   and not etl.about_election(concat_ws(' ', a.title, a.description));
insert into bld.x_member select record_id, kind, record_id, null from bld.x_record where kind = 'aid_project';

-- G. DDM relief orders and the district / upazila relief offices' notices --------------------------
-- Allocation orders: what was allocated, to which programme and area; nothing on whether the work
-- was done. Orders about MPs' or constituencies' allocations are left out (etl.about_election).
insert into bld.x_record (record_id, kind, source_key, source_url, title_bn, title_en, ministry, organization,
                          office_name, fiscal_year, published_at, detail, synced_at)
select 'R-' || r.id, 'relief_order', r.id, coalesce(etl.blank(r.detail_url), etl.blank(r.pdf_url)),
       -- (the collectors left HTML character references in: etl.html_text)
       case when r.title ~ '[ঀ-৿]' then etl.blank(etl.html_text(r.title)) end, case when r.title !~ '[ঀ-৿]' then etl.blank(etl.html_text(r.title)) end,
       'Ministry of Disaster Management and Relief', 'Department of Disaster Management', 'Department of Disaster Management',
       coalesce(etl.fy_text(r.fiscal_year), etl.fy(etl.mdy_date(r.order_date))),
       (etl.mdy_date(r.order_date)::timestamp) at time zone 'Asia/Dhaka',
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'DDM relief allocation order', 'programme', etl.blank(r.program),
         'order_date_as_printed', etl.blank(r.order_date),
         'districts_named', case when cardinality(r.districts_mentioned) > 0 then to_jsonb(r.districts_mentioned) end,
         'upazilas_named', case when cardinality(r.upazilas_mentioned) > 0 then to_jsonb(r.upazilas_mentioned) end,
         'order_pdf', etl.blank(r.pdf_url)
       )),
       r.scraped_at
  from src.relief_orders r
 where etl.blank(r.title) is not null and not etl.about_election(r.title);

insert into bld.x_record (record_id, kind, source_key, source_url, title_bn, title_en, ministry, organization,
                          office_name, fiscal_year, published_at, detail, synced_at)
select 'DL-' || o.id, 'relief_local', o.id,
       -- the notice's page on its office's portal: the copy keeps the path only ("/pages/notices/…"),
       -- which on DeshMap was a link to DeshMap's own 404 (independent check of R1)
       coalesce(case when o.detail_url ~ '^https?://' then o.detail_url
                     when o.detail_url ~ '^/' and o.portal ~ '^[a-z0-9.-]+\.gov\.bd$' then 'https://' || o.portal || o.detail_url end,
                case when o.pdf_url ~ '^https?://' then o.pdf_url end),
       case when o.title ~ '[ঀ-৿]' then etl.blank(etl.html_text(o.title)) end, case when o.title !~ '[ঀ-৿]' then etl.blank(etl.html_text(o.title)) end,
       'Ministry of Disaster Management and Relief', 'Department of Disaster Management',
       case o.office_type when 'drro' then 'District Relief and Rehabilitation Office, ' || initcap(o.district)
                          when 'pio' then 'Project Implementation Office, ' || coalesce(etl.blank(o.upazila), initcap(o.district)) end,
       etl.fy(etl.mdy_date(o.publish_date)), (etl.mdy_date(o.publish_date)::timestamp) at time zone 'Asia/Dhaka',
       jsonb_strip_nulls(jsonb_build_object(
         'source', case o.office_type when 'drro' then 'District relief office notice' else 'Upazila project implementation office notice' end,
         'programme', etl.blank(o.program), 'portal', etl.blank(o.portal), 'district_as_printed', etl.blank(o.district),
         'upazila_as_printed', etl.blank(o.upazila), 'published_as_printed', etl.blank(o.publish_date),
         'notice_pdf', etl.blank(o.pdf_url)
       )),
       o.scraped_at
  from src.ddm_local_orders o
 where etl.blank(o.title) is not null and not etl.about_election(o.title)
   -- a notice that is neither a relief programme's nor about a work, and the offices' staff and
   -- office matters (a named person's passport clearance, an office order, a tag-officer list,
   -- meeting minutes) are not (independent check of R1: 76 such notices were "works" headlined
   -- "Building work in Palashbari Upazila")
   and etl.relief_notice_kept(o.title, o.is_relief);
insert into bld.x_member select record_id, kind, record_id, null from bld.x_record where kind in ('relief_order', 'relief_local');

-- H. Agency project lists -------------------------------------------------------------------------
insert into bld.x_record (record_id, kind, source_url, title_en, title_bn, organization, office_name,
                          planned_start, planned_completion, status, detail, synced_at)
select 'AP-' || substr(md5(p.source || '|' || p.item_name || '|' || coalesce(p.period, '') || '|' || coalesce(p.location, '')
                           || case when p.dup > 1 then '|' || p.dup else '' end), 1, 12),
       -- (a list's address without its site - BARD's "/pages/projects/…" - is no link: it opened
       -- DeshMap's own 404; independent check of R1)
       'agency_project', case when p.source_url ~ '^https?://' then p.source_url end,
       case when p.item_name !~ '[ঀ-৿]' then etl.clean_title(etl.html_text(p.item_name)) end,
       case when p.item_name ~ '[ঀ-৿]' then etl.blank(etl.html_text(p.item_name)) end,
       case p.agency when 'BWDB' then 'Bangladesh Water Development Board' when 'CAAB' then 'Civil Aviation Authority of Bangladesh'
                     when 'BIWTA' then 'Bangladesh Inland Water Transport Authority' when 'BMDF' then 'Bangladesh Municipal Development Fund'
                     when 'BBA' then 'Bangladesh Bridge Authority' when 'BARD' then 'Bangladesh Academy for Rural Development'
                     when 'BMDA' then 'Barind Multipurpose Development Authority' else coalesce(etl.blank(p.authority), p.agency) end,
       coalesce(etl.blank(p.authority), p.agency),
       case when p.period ~* '^[a-z]{3}-\d{2}\s+[a-z]{3}-\d{2}$' then etl.mon_yy(split_part(p.period, ' ', 1)) end,
       case when p.period ~* '^[a-z]{3}-\d{2}(\s+[a-z]{3}-\d{2})?$'
            then (etl.mon_yy(regexp_replace(p.period, '^.*\s', '')) + interval '1 month - 1 day')::date end,
       etl.blank(p.status),
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'Agency project list (' || p.agency || ')', 'list', p.source, 'list_section', etl.blank(p.section),
         'list_row', p.row_no, 'row_kind', p.kind, 'period_as_printed', etl.blank(p.period),
         'location_as_printed', etl.blank(p.location), 'detail_as_printed', etl.blank(p.detail),
         'amount_as_printed', etl.blank(p.amount_raw)
       )),
       p.fetched_at
  from (select a.*, row_number() over (partition by a.source, a.item_name, coalesce(a.period, ''), coalesce(a.location, '') order by a.row_no) as dup
          from src.agency_project_pipeline a where etl.blank(a.item_name) is not null) p
 where not etl.election_work(p.item_name);
insert into bld.x_member select record_id, kind, record_id, null from bld.x_record where kind = 'agency_project';

-- An approval, an aid project or an agency list's project whose title is exactly the title of one
-- project DeshMap already has (gov_projects, or an ADP book project of its own) joins it
-- (independent check of R1: 106 ECNEC approvals and 28 BWDB list rows were second works of a
-- project, "Dhaka-Ashulia elevated expressway" twice). Titles compared by public.dm_norm with "(Nth
-- revised)" removed, at least 15 letters, and the title must name one project only. Measured 11
-- Dec 2026 on the 63 approvals the warehouse linked by code that have such a title: 63 of 63 name
-- the same project. A group of revisions joins when its approvals name one project.
create temporary table proj_title as
select k, min(root_id) as root_id
  from (select public.dm_norm(regexp_replace(t, '\s*[\(\[]\s*[^()\[\]]*(সংশোধিত|revised)\s*[\)\]]\s*$', '', 'i')) as k, m.root_id
          from src.gov_projects g
          join bld.member m on m.record_id = 'G-' || g.id
         cross join lateral (values (g.title), (g.title_bn)) v(t)
        union all
        select public.dm_norm(regexp_replace(t, '\s*[\(\[]\s*[^()\[\]]*(সংশোধিত|revised)\s*[\)\]]\s*$', '', 'i')), m.root_id
          from bld.x_record x join bld.x_member m using (record_id)
         cross join lateral (values (x.title_en), (x.title_bn)) v(t)
         where x.kind = 'adp_project') y
 where length(k) >= 15
 group by k having count(distinct root_id) = 1;
create temporary table proj_title_link as
select m.root_id as own_root, min(p.root_id) as root_id
  from bld.x_record x
  join bld.x_member m using (record_id)
  join bld.x_member r on r.record_id = m.root_id and r.root_id = r.record_id
 cross join lateral (values (x.title_en), (x.title_bn)) v(t)
  join proj_title p on p.k = public.dm_norm(regexp_replace(v.t, '\s*[\(\[]\s*[^()\[\]]*(সংশোধিত|revised)\s*[\)\]]\s*$', '', 'i'))
 where x.kind in ('ecnec_approval', 'aid_project', 'agency_project')
   and r.kind in ('ecnec_approval', 'aid_project', 'agency_project')
 group by m.root_id having count(distinct p.root_id) = 1;
update bld.x_member m set root_id = l.root_id, link = 'project_title'
  from proj_title_link l where m.record_id = l.own_root;
-- An agency list's project or an aid project of its own whose title is exactly the title of one
-- ECNEC approval that is a work of its own joins it (second independent check of R1: 8 projects in
-- BWDB's, BIWTA's and CAAB's ongoing lists were works beside their approval, "Padma Barrage (1st
-- phase)" twice). Two list rows with one title are not joined to each other: BMDF's lists repeat
-- "Water Supply Pipeline" for different towns, and BWDB's the name of a river dug in two periods.
create temporary table ecnec_title as
select public.dm_norm(regexp_replace(t, '\s*[\(\[]\s*[^()\[\]]*(সংশোধিত|revised)\s*[\)\]]\s*$', '', 'i')) as k, min(m.root_id) as root_id
  from bld.x_record x join bld.x_member m using (record_id)
 cross join lateral (values (x.title_en), (x.title_bn)) v(t)
 where x.kind = 'ecnec_approval'
   and exists (select 1 from bld.x_member r where r.record_id = m.root_id and r.root_id = r.record_id and r.kind = 'ecnec_approval')
 group by 1 having count(distinct m.root_id) = 1;
create temporary table ecnec_title_link as
select m.record_id as own_root, min(e.root_id) as root_id
  from bld.x_record x
  join bld.x_member m on m.record_id = x.record_id and m.root_id = m.record_id
 cross join lateral (values (x.title_en), (x.title_bn)) v(t)
  join ecnec_title e on e.k = public.dm_norm(regexp_replace(v.t, '\s*[\(\[]\s*[^()\[\]]*(সংশোধিত|revised)\s*[\)\]]\s*$', '', 'i'))
 where x.kind in ('aid_project', 'agency_project') and length(e.k) >= 15
 group by m.record_id having count(distinct e.root_id) = 1;
update bld.x_member m set root_id = l.root_id, link = 'ecnec_title'
  from ecnec_title_link l where m.record_id = l.own_root;

update bld.x_record x set detail = x.detail || jsonb_build_object('egp_tender_id', l.tender_id, 'egp_link', l.how)
  from bld.x_egp_link l where l.record_id = x.record_id;

-- every record has one place in a work, and its root is the root of that work -----------------------
delete from bld.x_member m where not exists (select 1 from bld.x_record x where x.record_id = m.record_id);
-- a record linked to a record that is itself linked elsewhere (an approval to the first approval
-- of its project, which belongs to an ADP project) takes that one's root
do $$
declare n int;
begin
  for i in 1..4 loop
    update bld.x_member m set root_id = r.root_id
      from bld.x_member r
     where m.root_id = r.record_id and r.root_id <> r.record_id and m.record_id <> r.record_id;
    get diagnostics n = row_count;
    exit when n = 0;
  end loop;
  select count(*) into n from bld.x_record x where not exists (select 1 from bld.x_member m where m.record_id = x.record_id);
  if n > 0 then raise exception '% R1 records have no work', n; end if;
  select count(*) into n from bld.x_member m
   where not exists (select 1 from bld.member b where b.record_id = m.root_id and b.root_id = b.record_id)
     and not exists (select 1 from bld.x_member b where b.record_id = m.root_id and b.root_id = b.record_id);
  if n > 0 then raise exception '% R1 records point at a record that is not the root of a work', n; end if;
end $$;

insert into bld.member select record_id, kind, root_id, link from bld.x_member;
analyze bld.member;

\echo step 12 other sources (round 2, R1)
select kind, count(*) as records,
       count(*) filter (where link is null and root_id = record_id) as own_work,
       count(*) filter (where link is not null) as linked,
       count(*) filter (where link like 'egp%') as to_egp,
       string_agg(distinct link, ', ') as links
  from bld.x_member group by kind order by kind;
