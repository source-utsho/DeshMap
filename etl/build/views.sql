-- Views over src shared by the nightly build (steps 10, 20) and the hourly tender update
-- (tenders.sql), so both apply the same rules. build.sh and tenders.sh create them before use and
-- drop them after: a view on a src table would block the copy stage, which replaces src tables.

-- The rule is a view so the hourly update (tenders.sql) applies exactly the same one.
create or replace view etl.v_tender_plan as
select distinct on (t.tender_id)
       t.tender_id, p.id as plan_id,
       count(*) over (partition by t.tender_id) as n_candidates
  from src.egp_tender_detail t
  join src.egp_app_plan_line p
    on p.app_id = t.app_id
   and left(t.package, length(p.package_no) + 1) = p.package_no || ' '
 order by t.tender_id,
          (btrim(substr(t.package, length(p.package_no) + 2)) = btrim(p.package_description)) desc,
          similarity(substr(t.package, length(p.package_no) + 2), p.package_description) desc,
          length(p.package_no) desc,
          (p.pkg_type = 'RevisePackage') desc,
          p.id desc;

-- Tenders: a view, so the hourly update (tenders.sql) builds a tender's row exactly as here.
create or replace view etl.v_tender_record as
select 'T-' || t.tender_id as record_id, 'tender'::text as kind, t.tender_id as source_key,
       t.tender_id, null::bigint as work_id,
       'https://www.eprocure.gov.bd/resources/common/ViewTender.jsp?id=' || t.tender_id as source_url,
       coalesce(etl.clean_title(t.brief_description), etl.clean_title(t.package)) as title_en, null::text as title_bn,
       etl.blank(t.brief_description) as description,
       t.ministry, t.organization,
       coalesce(p.pe_office, ad.procuring_entity) as office_name,
       etl.nature(t.procurement_nature) as procurement_nature, t.procurement_method,
       t.source_of_funds as funding_source, etl.blank(x.development_partner) as development_partner,
       nullif(t.project_code, 'Not applicable') as project_code, etl.blank(t.project_name) as project_name,
       coalesce(p.package_no, split_part(t.package, ' ', 1)) as package_no,
       null::numeric as value_taka, null::text as value_kind,
       etl.fy(t.published_at_local::date) as fiscal_year,
       etl.dhaka(t.published_at_local) as published_at, etl.dhaka(t.closes_at_local) as closes_at,
       etl.dhaka(greatest(t.opens_at_local, t.closes_at_local)) as opens_at,
       null::date as signed_at, l.tentative_start_on as planned_start, l.tentative_completion_on as planned_completion,
       null::date as actual_end,
       case when s.status = 'cancelled' then 'Cancelled' else etl.blank(x.tender_status) end as status,
       null::bigint as firm_id, null::int as n_bids,
       coalesce(etl.blank(x.official_name), t.official_name) as official_name,
       etl.blank(x.official_designation) as official_designation,
       etl.blank(x.official_phone) as official_phone, etl.blank(x.official_email) as official_email,
       etl.blank(x.official_address) as office_address,
       jsonb_strip_nulls(jsonb_build_object(
         'event_type', t.event_type, 'category', t.category, 'invitation_ref', t.invitation_ref,
         'package', t.package, 'evaluation_type', t.evaluation_type, 'eligibility', t.eligibility,
         'procuring_entity_code', etl.blank(t.procuring_entity_code), 'app_id', t.app_id,
         'office_city', t.city, 'office_thana', t.thana, 'office_district', s.district_canonical,
         'office_division', etl.blank(x.division), 'amendment', etl.blank(t.amendment_text),
         'document_price_taka', t.document_price_taka, 'document_price', etl.blank(t.document_price),
         'mode_of_payment', etl.blank(t.mode_of_payment),
         'procurement_type', x.procurement_type, 'invitation_for', etl.blank(x.invitation_for),
         'budget_type', x.budget_type, 'document_last_selling_at', etl.dhaka(x.doc_last_selling_at),
         'pre_tender_meeting_start_at', etl.dhaka(x.pre_meeting_start_at),
         'pre_tender_meeting_end_at', etl.dhaka(x.pre_meeting_end_at),
         'security_last_at', etl.dhaka(x.security_last_at), 'security_office', etl.blank(x.security_office),
         'security_valid_until', x.security_valid_on, 'tender_valid_until', x.tender_valid_on,
         'document_available', etl.blank(x.document_available), 'document_fees', etl.blank(x.document_fees),
         'official_fax', etl.blank(x.official_fax),
         'cancelled_at', s.cancelled_at,
         'lot', case when l.tender_id is not null then jsonb_strip_nulls(jsonb_build_object(
             'lot_no', l.lot_no, 'identification', l.identification, 'location', l.location,
             'security_taka', l.security_taka, 'security_usd', etl.blank(l.security_usd),
             'tentative_start', l.tentative_start_on, 'tentative_completion', l.tentative_completion_on)) end
       )) as detail,
       t.captured_at as synced_at
  from src.egp_tender_detail t
  join src.egp_tender_status s using (tender_id)
  left join src.egp_tender_notice_extra x using (tender_id)
  left join src.egp_tender_lot l on l.tender_id = t.tender_id and l.lot_index = 1
  left join etl.v_tender_plan tp on tp.tender_id = t.tender_id
  left join src.egp_app_plan_line p on p.id = tp.plan_id
  left join src.egp_award_detail ad on ad.tender_id = t.tender_id
 -- the e-GP system's own demonstration notice is not a procurement (etl.is_test_notice)
 where not etl.is_test_notice(t.brief_description);

