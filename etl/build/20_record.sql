-- Step 20: pub_next.record, one row per source record (tender, contract, plan package, portal
-- work, ADP project; round 2, R1: the other sources of 12_sources.sql) with the typed columns of
-- docs/DATA.md §3 and every other published field in
-- detail (jsonb, English snake_case keys). Also the per-record facts later steps need:
-- bld.cms (eCMS status per tender), bld.record_office (office identity per record).

drop table if exists bld.cms, bld.experience, bld.plan_lots, bld.record_plan;

-- eCMS and experience certificate per tender (a tender can have 2-5 eCMS lines: the latest wins).
create table bld.cms as
select distinct on (tender_id) tender_id, status, nature, contract_start, contract_end, contract_amount_bdt,
       cms_ref, count(*) over (partition by tender_id) as n_lines
  from src.egp_cms_contract where tender_id is not null
 order by tender_id, line_no desc;
alter table bld.cms add primary key (tender_id);

create table bld.experience as
select distinct on (tender_id) tender_id, status, issued_on, certificate_no, end_date
  from src.egp_experience where tender_id is not null
 order by tender_id, (status = 'Completed') desc, issued_on desc nulls last;
alter table bld.experience add primary key (tender_id);

create table bld.plan_lots as
select app_id, pkg_id, pkg_type,
       jsonb_agg(jsonb_strip_nulls(jsonb_build_object('lot_no', lot_no, 'description', lot_description,
                 'quantity', qty, 'unit', unit, 'estimate_taka', est_cost_taka)) order by lot_seq) as lots
  from src.egp_app_package_lot group by app_id, pkg_id, pkg_type;
create index on bld.plan_lots (app_id, pkg_id, pkg_type);

-- plan of each record's work (for the nature and office of tenders and contracts)
create table bld.record_plan as
select m.record_id, substr(m.root_id, 3)::bigint as plan_id
  from bld.member m where m.root_id like 'P-%' and m.kind in ('tender', 'contract');
alter table bld.record_plan add primary key (record_id);

-- tenders come from the view etl.v_tender_record (views.sql), shared with the hourly update
drop table if exists pub_next.record;
create table pub_next.record as
select u.record_id, u.kind, u.source_key, u.tender_id, etl.stable_id(m.root_id) as work_id, u.source_url,
       u.title_en, u.title_bn, u.description, u.ministry, u.organization, u.office_name,
       etl.office_id(u.organization, u.office_name) as office_id,
       u.procurement_nature, u.procurement_method, u.funding_source, u.development_partner, u.project_code,
       u.project_name, u.package_no, u.value_taka, u.value_kind, u.fiscal_year, u.published_at, u.closes_at,
       u.opens_at, u.signed_at, u.planned_start, u.planned_completion, u.actual_end, u.status, u.firm_id,
       u.n_bids, u.official_name, u.official_designation, u.official_phone, u.official_email,
       u.office_address, u.detail, u.synced_at
  from (
-- tenders ---------------------------------------------------------------------------------------
select * from etl.v_tender_record
union all
-- contracts -------------------------------------------------------------------------------------
select 'C-' || c.id, 'contract', c.id, c.tender_id, null,
       case when c.detail_url like '/%' then 'https://www.eprocure.gov.bd' || c.detail_url
            when c.detail_url like 'http%' then c.detail_url end,
       -- the award page's package name is the title as typed; the contract list's title is the
       -- reference with the package number cut off, often badly ("House/EM Electrical …",
       -- "No:35.01.0000… Procurement …"): 51,422 titles on 9 Dec 2026. A very short package name
       -- ("Works.") gives way to the list's title.
       case when length(etl.clean_title(etl.strip_package(ad.package_name, ad.package_no))) >= 12
                 or etl.clean_title(c.title) is null
            then etl.clean_title(etl.strip_package(ad.package_name, ad.package_no))
            else etl.clean_title(c.title) end, null,
       coalesce(etl.blank(pe.contract_description), etl.blank(ad.award_for)),
       c.ministry, coalesce(etl.blank(pe.agency), p.organization, t.organization),
       coalesce(etl.blank(ad.procuring_entity), c.procuring_entity),
       -- the award page's "award for" (Works / Goods / Physical Services) when nothing else says:
       -- 87,533 contracts had no nature on 9 Dec 2026 and goods were headlined "Government work"
       coalesce(etl.nature(t.procurement_nature), etl.nature(p.procurement_nature), etl.nature(cm.nature), etl.nature(ad.award_for)),
       c.procurement_method,
       coalesce(etl.blank(c.source_of_funds), etl.blank(pe.budget_source)),
       etl.blank(pe.development_partner),
       coalesce(etl.blank(c.project_code), etl.blank(pe.project_code)),
       coalesce(etl.blank(c.project_name), nullif(etl.blank(ad.project_name), 'Not Applicable')),
       etl.blank(ad.package_no),
       coalesce(ad.contract_value_taka, case when c.value_confidence is distinct from 'none' then c.value_taka end),
       case when coalesce(ad.contract_value_taka, case when c.value_confidence is distinct from 'none' then c.value_taka end) is not null then 'contract' end,
       etl.fy(coalesce(ad.signed_on, c.signing_date)),
       etl.dhaka(pe.advertisement_at), null, null,
       coalesce(ad.signed_on, c.signing_date), pe.planned_start, pe.planned_completion,
       case when cm.status = 'Completed' then cm.contract_end end,
       coalesce(case when ex.status = 'Completed' or cm.status = 'Completed' then 'Completed' end, cm.status, ex.status),
       case when fc.tenderer_id > 0 then fc.tenderer_id else etl.stable_id('firm:' || fc.contractor_key) end,
       ad.tenders_received,
       etl.blank(ad.authorised_officer), etl.blank(ad.officer_designation), null, null, null,
       jsonb_strip_nulls(jsonb_build_object(
         'ref_title', c.ref_title, 'office_district', c.canon_district, 'pkg_lot_id', c.pkg_lot_id,
         'contractor', c.contractor, 'contractor_address', etl.mask_address(coalesce(etl.blank(ad.supplier_location), fc.contractor_location)),
         'value_as_printed', c.value_raw,
         'value_source', case when ad.contract_value_taka is not null then 'award_page'
                              when c.value_confidence is distinct from 'none' and c.value_taka is not null then 'contract_list' end, 'value_currency', case when c.value_confidence = 'none' then c.value_entry_unit end,
         'award_for', etl.blank(ad.award_for), 'package_name', etl.blank(ad.package_name),
         'notification_of_award_on', ad.noa_on, 'tenders_sold', ad.tenders_sold,
         'tenders_responsive', ad.tenders_responsive, 'supplier', etl.blank(ad.supplier),
         'tenderer_id', nullif(fc.tenderer_id, 0),
         'office_code', etl.blank(pe.pe_code), 'invitation_ref', etl.blank(pe.invitation_ref),
         'budget_source', etl.blank(pe.budget_source), 'advertised_at', etl.dhaka(pe.advertisement_at),
         'planned_start', pe.planned_start, 'planned_completion', pe.planned_completion,
         'completion_label', pe.completion_label, 'contract_no', etl.blank(pe.contract_no),
         'contract_description', etl.blank(pe.contract_description),
         'work_location', etl.blank(pe.work_location), 'joint_venture_shares', etl.blank(pe.jv_share),
         'performance_security_in_time', pe.perf_security_in_time, 'signed_in_time', pe.signed_in_time,
         'ecms', case when cm.tender_id is not null then jsonb_strip_nulls(jsonb_build_object(
             'reference', cm.cms_ref, 'status', cm.status, 'start', cm.contract_start, 'end', cm.contract_end,
             'amount_taka', cm.contract_amount_bdt, 'lines', cm.n_lines)) end,
         'experience_certificate', case when ex.tender_id is not null then jsonb_strip_nulls(jsonb_build_object(
             'number', ex.certificate_no, 'issued_on', ex.issued_on, 'status', ex.status)) end
       )),
       coalesce(ad.captured_at, etl.dhaka(c.scraped_at))
  from src.egp_contracts c
  left join src.egp_award_detail ad using (tender_id)
  left join src.egp_award_page_extra pe using (tender_id)
  left join src.firm_contract fc on fc.contract_id = c.id
  left join bld.cms cm on cm.tender_id = c.tender_id
  left join bld.experience ex on ex.tender_id = c.tender_id
  left join src.egp_tender_detail t on t.tender_id = c.tender_id
  left join bld.record_plan rp on rp.record_id = 'C-' || c.id
  left join src.egp_app_plan_line p on p.id = rp.plan_id
union all
-- plan packages ---------------------------------------------------------------------------------
select 'P-' || p.id, 'plan', p.id, null, null,
       'https://www.eprocure.gov.bd/resources/common/ViewPackageDetail.jsp?appId=' || p.app_id ||
         '&pkgId=' || p.pkg_id || '&pkgType=' || p.pkg_type || '&from=home',
       etl.clean_title(p.package_description), null, etl.blank(p.package_description),
       p.ministry, p.organization, p.pe_office,
       etl.nature(p.procurement_nature), p.procurement_method, p.source_of_fund,
       etl.blank(p.development_partners), null, nullif(p.project_name, 'Not Applicable'),
       p.package_no,
       p.est_cost_taka, case when p.est_cost_taka is not null then 'estimate' end,
       etl.fy_text(p.financial_year),
       null, null, null, null, null, p.date_completion, null, null, null, null,
       etl.blank(o.procuring_entity), null, null, null, null,
       jsonb_strip_nulls(jsonb_build_object(
         'app_id', p.app_id, 'package_id', p.pkg_id, 'package_type', p.pkg_type, 'app_code', p.app_code,
         'ministry_division', etl.blank(p.division), 'office_district', p.district,
         'budget_type', p.budget_type, 'advance_procurement_app', p.advance_procurement_app,
         'advance_procurement_package', p.advance_procurement_pkg, 'emergency_type', p.emergency_type,
         'category', p.category, 'approving_authority', p.approving_authority,
         'prequalification_required', etl.blank(p.pq_requires), 'procurement_type', p.procurement_type,
         'package_kind', p.package_type, 'days_to_signing', p.days_to_signing, 'n_lots', p.n_lots,
         'egp_office_id', p.office_id, 'signed_by', etl.blank(o.signed_by),
         'planned_advertisement', p.date_advertisement, 'planned_submission', p.date_submission,
         'planned_opening', p.date_opening, 'planned_evaluation_report', p.date_evaluation_report,
         'planned_award_approval', p.date_approval_award, 'planned_notification_of_award', p.date_noa,
         'planned_signing', p.date_signing, 'planned_completion', p.date_completion,
         'read_incompletely', nullif(p.is_partial, false), 'lots', pl.lots
       )),
       p.loaded_at
  from src.egp_app_plan_line p
  left join src.egp_app_package_official o on o.id = p.id
  left join bld.plan_lots pl on pl.app_id = p.app_id and pl.pkg_id = p.pkg_id and pl.pkg_type = p.pkg_type
union all
-- union and upazila portal works (Bangla) -------------------------------------------------------
select w.record_id, 'local_work', null, null, null, w.page_url,
       -- a heading in the title column (a programme name) gives way to the description (step 10)
       null, w.title_shown, etl.blank(w.description),
       null, case w.level when 'union' then 'Union Parishad' else 'Upazila Parishad' end,
       -- the portal's English title often ends in "Union" / "Upazila" already ("Pankhali Union"):
       -- not "Pankhali Union Union Parishad" (review round 2: 3,184 offices)
       regexp_replace(coalesce(etl.blank(po.title_en), w.portal_name), '\s+(union|upazila)(\s+parishad)?\s*$', '', 'i')
         || case w.level when 'union' then ' Union Parishad' else ' Upazila Parishad' end,
       'works', null, null, null, null, etl.blank(w.project_name), null,
       w.allocation_taka, case when w.allocation_taka is not null then 'allocation' end,
       etl.fy(coalesce(d.start_on, d.end_on)),
       null, null, null, null, d.start_on, d.end_on,
       -- either encoding of য় (etl.council_status; review round 2: 11,047 lines were missed)
       case when etl.council_done(w.status_text, w.progress_text) then d.end_on end,
       etl.council_status(w.status_text),
       null, null, null, null, null, null, null,
       jsonb_strip_nulls(jsonb_build_object(
         'level', w.level, 'portal', w.host, 'portal_name', w.portal_name, 'serial', etl.blank(w.serial_text),
         'title_as_printed', case when w.heading then etl.blank(w.title) end,
         'ward', etl.blank(w.ward), 'allocation_as_printed', etl.blank(w.allocation_taka_text),
         'allocation_in_kind', etl.blank(w.allocation_other), 'start_as_printed', etl.blank(w.start_text),
         'end_as_printed', etl.blank(w.end_text), 'updated_as_printed', etl.blank(w.updated_text),
         'progress', etl.blank(w.progress_text), 'status_as_printed', etl.blank(w.status_text),
         'files', etl.blank(w.files_text), 'programme', etl.blank(w.project_name)
       )),
       w.loaded_at
  from bld.local_work w
  -- Dates no line can have are not read (the printed text stays in detail): a start more than two
  -- years ahead ("15 June 2079"), or a start after the end, where either could be the slip
  -- (review round 2: 146 lines).
  cross join lateral (
    select case when w.start_on > w.end_on then null
                when w.start_on > current_date + 730 then null else w.start_on end as start_on,
           case when w.start_on > w.end_on and w.start_on <= current_date + 730 then null
                when w.end_on > current_date + 1825 then null else w.end_on end as end_on) d
  left join src.national_portal_office po on po.subdomain = w.host
union all
-- ADP and other government projects ---------------------------------------------------------------
select 'G-' || g.id, 'project', null, null, null, null,
       case when g.title !~ '[ঀ-৿]' then g.title end,
       coalesce(etl.blank(g.title_bn), case when g.title ~ '[ঀ-৿]' then g.title end),
       coalesce(etl.blank(g.description_bn), etl.blank(g.description)),
       g.ministry_name, coalesce(etl.blank(g.agency_name), g.responsible_authority), g.responsible_authority,
       null, null, case when g.is_foreign_aid then 'Government and foreign aid' end, null,
       g.adp_project_id, coalesce(g.title_bn, g.title), null,
       g.allocated_amount, case when g.allocated_amount is not null then 'allocation' end,
       etl.fy(g.updated_at::date),
       null, null, null, null, g.project_start_date::date, g.deadline::date, null,
       etl.blank(g.approval_status_name), null, null, null, null, null, null, null,
       jsonb_strip_nulls(jsonb_build_object(
         'source', g.source, 'description_en', etl.blank(g.description), 'adp_project_id', g.adp_project_id,
         'fd_code', g.fd_code, 'sector', g.sector_name, 'sub_sector', g.sub_sector_name,
         'project_type', g.project_type_name, 'priority', g.priority_name, 'funding_status', g.funding_status,
         'implementing_agency', g.responsible_authority, 'implementing_agency_bn', g.responsible_authority_bn,
         'contractor', etl.blank(g.contractor), 'district_as_printed', g.district,
         'total_project_cost_taka', g.total_project_cost, 'past_allocation_taka', g.past_allocation,
         'government_taka', g.gob_amount, 'foreign_aid_taka', g.foreign_aid_amount,
         'capital_allocation_taka', g.capital_allocation, 'revenue_allocation_taka', g.revenue_allocation,
         'spent_to_date_taka', g.cumul_exp_total, 'spent_capital_taka', g.cumul_exp_capital,
         'spent_revenue_taka', g.cumul_exp_revenue, 'utilization_rate', g.utilization_rate,
         'financial_breakdown', g.financial_breakdown, 'duration_years', g.duration_years
       )),
       g.updated_at at time zone 'Asia/Dhaka'
  from src.gov_projects g
union all
-- round 2, R1: the other warehouse sources (12_sources.sql builds them in this shape)
select * from bld.x_record
  ) u
  join bld.member m using (record_id);

alter table pub_next.record add primary key (record_id);
alter table pub_next.record alter column work_id set not null;

-- A council named from its web address ("2notetuliaup…" -> "2Notetulia Union Parishad"; review
-- round 7: 117 offices) is "2 No. Tetulia Union Parishad". The office id stays the one of the
-- name as collected, so the office's link does not change.
update pub_next.record
   set office_name = (regexp_match(office_name, '^([0-9]+)No'))[1] || ' No. '
                     || initcap(substr(office_name, length((regexp_match(office_name, '^([0-9]+)No'))[1]) + 3))
 where kind = 'local_work' and office_name ~ '^[0-9]+No[a-z]';

-- A bare 13- or 17-digit number in an office address (etl.mask_address, 00_rules.sql).
update pub_next.record set office_address = etl.mask_address(office_address)
 where office_address ~ '[0-9]{13}' and office_address is distinct from etl.mask_address(office_address);

-- National ID numbers printed in a firm's address or anywhere else (etl.mask_nid, 00_rules.sql).
-- The cheap word test first: the full pattern over every record's text takes a minute.
update pub_next.record set
       title_en = etl.mask_nid(title_en), title_bn = etl.mask_nid(title_bn),
       description = etl.mask_nid(description), office_address = etl.mask_nid(office_address),
       official_name = etl.mask_nid(official_name), official_designation = etl.mask_nid(official_designation),
       official_phone = etl.mask_nid(official_phone), official_email = etl.mask_nid(official_email),
       project_name = etl.mask_nid(project_name), detail = etl.mask_nid_jsonb(detail)
 where lower(concat_ws(' ', title_en, title_bn, description, office_address, official_name, official_designation,
                       official_phone, official_email, project_name, detail::text))
         ~ ('(nid|n\.i\.d|national|smart|voter|' || etl.bn_either('জাতীয়') || '|এনআইডি|ভোটার)')
   and etl.has_nid(concat_ws(' ', title_en, title_bn, description, office_address, official_name, official_designation,
                             official_phone, official_email, project_name, detail::text));

-- The warehouse's redaction marks (etl.unredact, 00_rules.sql): "[…]" in the text, and a field that
-- was nothing but marks is left out (and so is not read as a status, a programme or a title).
-- A column that was nothing but marks is left out too (review round 3: 306 records showed
-- "Project: […]" and 412 "Description: […]" as if published).
update pub_next.record set
       title_en = etl.unredact(title_en), title_bn = etl.unredact(title_bn),
       description = case when etl.redaction_only(description) then null else etl.unredact(description) end,
       office_address = case when etl.redaction_only(office_address) then null else etl.unredact(office_address) end,
       project_name = case when etl.redaction_only(project_name) then null else etl.unredact(project_name) end,
       detail = etl.unredact_jsonb(detail)
 where concat_ws(' ', title_en, title_bn, description, office_address, project_name, detail::text) ~ '(অপসারিত|PDPO-|redacted)';

-- A tender with neither a plan nor an award names no office. Other tenders of the same
-- organisation printed with the same official address (or the same procuring-entity code),
-- that do name an office, name one office only: that office. detail.office_name_from says so.
update pub_next.record r
   set office_name = x.office_name, office_id = etl.office_id(r.organization, x.office_name),
       detail = r.detail || jsonb_build_object('office_name_from', x.basis)
  from (
    with k as (
      select record_id, etl.name_key(organization) as org, etl.name_key(office_address) as addr,
             etl.name_key(detail ->> 'procuring_entity_code') as code, office_name
        from pub_next.record where kind = 'tender'
    ), by_addr as (
      select org, addr, min(office_name) as office_name from k
       where office_name is not null and addr is not null and org is not null
       group by org, addr having count(distinct etl.name_key(office_name)) = 1
    ), by_code as (
      select org, code, min(office_name) as office_name from k
       where office_name is not null and code is not null and org is not null
       group by org, code having count(distinct etl.name_key(office_name)) = 1
    )
    select k.record_id, coalesce(a.office_name, c.office_name) as office_name,
           case when a.office_name is not null then 'same_official_address' else 'same_procuring_entity_code' end as basis
      from k left join by_addr a using (org, addr) left join by_code c using (org, code)
     where k.office_name is null and coalesce(a.office_name, c.office_name) is not null
  ) x
 where x.record_id = r.record_id;
create index record_work on pub_next.record (work_id);
create index record_tender on pub_next.record (tender_id) where tender_id is not null;
create index record_office on pub_next.record (office_id);
create index record_firm on pub_next.record (firm_id) where firm_id is not null;
analyze pub_next.record;

\echo step 20 record
select kind, count(*) as records, count(title_en) as title_en, count(title_bn) as title_bn,
       count(value_taka) as with_value, count(office_id) as with_office, count(firm_id) as with_firm,
       count(source_url) as with_url
  from pub_next.record group by kind order by kind;
