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
       (select min(g.id::text) from src.gov_projects g where g.fd_code = c.code and g.data_source = 'adp') as g_id,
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

-- (the implementing agency is the project's office, as for gov_projects)
insert into bld.x_record (record_id, kind, source_url, title_en, title_bn, ministry, organization, office_name,
                          funding_source, project_code, project_name, value_taka, value_kind, fiscal_year,
                          planned_start, planned_completion, status, detail, synced_at)
select 'A-' || c.code, 'adp_project', null, c.title_en, c.title_bn, c.ministry_division, c.agency, c.agency,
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
       case when a.project_name ~ '[ঀ-৿]' then etl.blank(a.project_name) end,
       case when a.project_name !~ '[ঀ-৿]' then etl.blank(a.project_name) end,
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
  left join src.ecnec_approval_detail d on d.record_id = a.record_id;

-- the ADP project of the linked code (gov_projects first, then the A- record), else the first
-- approval of the same project (revisions of one project are one work)
insert into bld.x_member
with linked as (
  select distinct on (l.record_id) l.record_id,
         coalesce((select m.root_id from bld.x_member m where m.record_id = 'A-' || l.project_code),
                  (select 'G-' || min(g.id::text) from src.gov_projects g where g.fd_code = l.project_code and g.data_source = 'adp'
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
       etl.clean_title(n.bid_description), etl.bank_nature(n.procurement_group), etl.blank(n.procurement_method_code),
       'World Bank', 'World Bank', etl.blank(n.project_id), etl.blank(n.project_name), etl.blank(n.bid_reference_no),
       case when n.currency = 'BDT' then n.signed_price end,
       case when n.currency = 'BDT' and n.signed_price is not null then 'contract' end,
       etl.fy(n.notice_date), (n.notice_date::timestamp) at time zone 'Asia/Dhaka',
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'World Bank contract award notice',
         'notice_id', n.notice_id, 'notice_date', n.notice_date, 'currency', etl.blank(n.currency),
         'signed_price', n.signed_price, 'bids_evaluated', n.n_evaluated, 'bids_rejected', n.n_rejected,
         'winners', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                              'name', etl.firm_name_shown(w.name), 'egp_tenderer_id', w.egp_tenderer_id,
                              'evaluated_price', w.evaluated_price, 'currency', etl.blank(w.currency))) order by w.ordinal)
                       from src.wb_award_winner w where w.notice_id = n.notice_id)
       )),
       n.fetched_at
  from src.wb_award_notice n;

create temporary table wb_pkg as
select lower(regexp_replace(ad.package_no, '[^A-Za-z0-9]+', '', 'g')) as k, c.tender_id,
       coalesce(c.signing_date, ad.signed_on) as signed_at, coalesce(ad.contract_value_taka, c.value_taka) as value_taka
  from src.egp_contracts c join src.egp_award_detail ad on ad.tender_id = c.tender_id
 where etl.blank(ad.package_no) is not null;
create index on wb_pkg (k);
analyze wb_pkg;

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
       etl.clean_title(c.description), etl.bank_nature(c.procurement_group), etl.blank(c.method),
       'World Bank', 'World Bank', etl.blank(c.project_id), etl.blank(c.project_name), etl.blank(c.contract_ref),
       etl.fy(c.signed_on), c.signed_on,
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'World Bank contract (prior review)',
         'contract_id', c.contr_id, 'amount_usd', c.amount_usd, 'supplier', etl.firm_name_shown(c.supplier_names, c.method),
         'supplier_country', etl.blank(c.supplier_countries), 'review_type', etl.blank(c.review_type),
         'no_objection_on', c.no_objection_on, 'sector', etl.blank(c.sector), 'bank_fiscal_year', c.fiscal_year
       )),
       c.loaded_at
  from src.wb_contract_award c;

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

-- D. BPPA award reports and award notices ---------------------------------------------------------
insert into bld.x_record (record_id, kind, source_key, source_url, title_en, description, ministry, organization,
                          office_name, procurement_nature, procurement_method, funding_source, development_partner,
                          project_code, project_name, package_no, value_taka, value_kind, fiscal_year,
                          published_at, signed_at, planned_completion, n_bids, detail, synced_at)
select 'B-' || b.record_id, 'bppa_award', b.record_id, etl.blank(b.detail_url),
       coalesce(etl.clean_title(etl.strip_package(b.package_name, b.package_no)), etl.clean_title(b.contract_description)),
       etl.blank(b.contract_description), etl.blank(b.ministry), etl.blank(b.agency), etl.blank(b.pe_name),
       etl.nature(b.award_for), etl.blank(b.procurement_method), etl.blank(b.budget_source),
       etl.blank(b.development_partner), nullif(etl.blank(b.project_code), 'Not applicable'), etl.blank(b.project_name),
       etl.blank(b.package_no),
       b.value_bdt, case when b.value_bdt is not null then 'contract' end,
       etl.fy(coalesce(b.contract_signing_date, b.noa_date)),
       (b.noa_date::timestamp) at time zone 'Asia/Dhaka', b.contract_signing_date, b.completion_date,
       b.tenders_received,
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'BPPA contract award report (Schedule 9)',
         'supplier', etl.firm_name_shown(b.supplier_name, b.procurement_method),
         'delivery_location', etl.blank(b.delivery_location), 'procuring_entity_code', etl.blank(b.pe_code),
         'procuring_entity_district', etl.blank(b.pe_district), 'invitation_ref', etl.blank(b.invitation_ref),
         'tendering_method', etl.blank(b.tendering_method), 'advertisement_date', b.advertisement_date,
         'noa_date', b.noa_date, 'tenders_sold', b.tenders_sold, 'tenders_received', b.tenders_received,
         'tenders_responsive', b.tenders_responsive, 'value_as_printed', b.value_amount,
         'currency', etl.blank(b.value_currency), 'egp_tender_id_printed', b.embedded_tender_id,
         'reading_flags', case when cardinality(b.quality_flags) > 0 then to_jsonb(b.quality_flags) end
       )),
       b.fetched_at
  from src.bppa_contract_award b;

insert into bld.x_record (record_id, kind, source_key, source_url, title_en, ministry, organization, office_name,
                          package_no, value_taka, value_kind, fiscal_year, published_at, n_bids, detail, synced_at)
select 'BN-' || b.noa_id, 'bppa_noa', b.noa_id, etl.blank(b.file_url),
       case when b.title ~* '^\s*(notification|notice)\s+of\s+award|^\s*noa\M' or etl.blank(b.title) is null
            then etl.clean_title(b.reference_description) else etl.clean_title(b.title) end,
       etl.blank(b.ministry), etl.blank(b.agency), etl.blank(b.report_pe_name),
       coalesce(etl.blank(b.report_package_no), etl.blank(b.ref_no)),
       case when coalesce(b.accepted_price_currency, 'BDT') = 'BDT' then b.accepted_price_amount end,
       case when coalesce(b.accepted_price_currency, 'BDT') = 'BDT' and b.accepted_price_amount is not null then 'contract' end,
       etl.fy(coalesce(b.report_noa_date, b.publication_date)),
       (b.publication_date::timestamp) at time zone 'Asia/Dhaka', b.tenders_received,
       jsonb_strip_nulls(jsonb_build_object(
         'source', 'BPPA website award notice',
         'winner', etl.firm_name_shown(coalesce(b.successful_tenderer, b.consultant_name), concat_ws(' ', b.title, b.reference_description)),
         'reference', etl.blank(b.ref_no), 'reference_description', etl.blank(b.reference_description),
         'noa_date', b.report_noa_date, 'published_on', b.publication_date, 'form', etl.blank(b.form_code),
         'document_kind', etl.blank(b.text_class), 'letter_value_as_read', b.letter_value_amount,
         'accepted_price_currency', etl.blank(b.accepted_price_currency),
         'egp_tender_id_printed', b.embedded_tender_id
       )),
       coalesce(b.parsed_at, b.first_seen)
  from src.bppa_noa b
 where coalesce(etl.blank(b.reference_description),
                case when b.title !~* '^\s*(notification|notice)\s+of\s+award|^\s*noa\M' then etl.blank(b.title) end) is not null;
-- (an individual consultant's NOA titled by the post - "… Expert (Individual Consultant)" -
-- names a person as winner: etl.firm_name_shown is given the title as the method)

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
       etl.clean_title(c.contract_description), etl.bank_nature(c.procurement_category), etl.blank(c.procurement_method),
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
 where c.row_key ~ '^aiib:[0-9a-f]{24}:[0-9]{1,3}$';

insert into bld.x_record (record_id, kind, source_url, title_en, funding_source, development_partner, project_code,
                          project_name, package_no, value_taka, value_kind, fiscal_year, published_at, signed_at,
                          detail, synced_at)
select 'MN-' || replace(n.notice_key, ':', '-'), 'mdb_award', etl.blank(n.page_url),
       etl.clean_title(coalesce(etl.blank(n.description), n.project_name)), n.bank,
       case n.bank when 'AIIB' then 'Asian Infrastructure Investment Bank (AIIB)' when 'IsDB' then 'Islamic Development Bank (IsDB)' else n.bank end,
       etl.blank(n.project_code), etl.blank(n.project_name), etl.blank(n.contract_ref),
       case when n.contract_currency = 'BDT' then n.contract_price end,
       case when n.contract_currency = 'BDT' and n.contract_price is not null then 'contract' end,
       etl.fy(coalesce(n.signing_date, n.notice_date)), (n.notice_date::timestamp) at time zone 'Asia/Dhaka', n.signing_date,
       jsonb_strip_nulls(jsonb_build_object(
         'source', n.bank || ' contract award notice', 'notice_type', etl.blank(n.notice_type),
         'contract_price', n.contract_price, 'currency', etl.blank(n.contract_currency),
         'contractor', etl.firm_name_shown(n.contractor_name), 'contractor_country', etl.blank(n.contractor_country),
         'sector', etl.blank(n.sector), 'bidders', n.n_bidders, 'documents_read', etl.blank(n.parse_status)
       )),
       n.fetched_at
  from src.mdb_award_notice n
 where n.notice_key ~ '^(aiib:[0-9a-f]{24}|isdb:[0-9]{1,8})$';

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
       case when r.title ~ '[ঀ-৿]' then etl.blank(r.title) end, case when r.title !~ '[ঀ-৿]' then etl.blank(r.title) end,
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
select 'DL-' || o.id, 'relief_local', o.id, coalesce(etl.blank(o.detail_url), etl.blank(o.pdf_url)),
       case when o.title ~ '[ঀ-৿]' then etl.blank(o.title) end, case when o.title !~ '[ঀ-৿]' then etl.blank(o.title) end,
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
   -- a notice that is neither a relief programme's nor about a work (meetings, staff, forms) is not
   and (o.is_relief or etl.work_type(o.title, null) <> 'other');
insert into bld.x_member select record_id, kind, record_id, null from bld.x_record where kind in ('relief_order', 'relief_local');

-- H. Agency project lists -------------------------------------------------------------------------
insert into bld.x_record (record_id, kind, source_url, title_en, title_bn, organization, office_name,
                          planned_start, planned_completion, status, detail, synced_at)
select 'AP-' || substr(md5(p.source || '|' || p.item_name || '|' || coalesce(p.period, '') || '|' || coalesce(p.location, '')
                           || case when p.dup > 1 then '|' || p.dup else '' end), 1, 12),
       'agency_project', etl.blank(p.source_url),
       case when p.item_name !~ '[ঀ-৿]' then etl.clean_title(p.item_name) end,
       case when p.item_name ~ '[ঀ-৿]' then etl.blank(p.item_name) end,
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
          from src.agency_project_pipeline a where etl.blank(a.item_name) is not null) p;
insert into bld.x_member select record_id, kind, record_id, null from bld.x_record where kind = 'agency_project';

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
