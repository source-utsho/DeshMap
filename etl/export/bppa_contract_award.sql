-- BPPA contract award reports (Rule 49, Schedule 9), parsed. Round 2, R1: record kind
-- bppa_award (B-<record_id>); linked to its e-GP tender where the warehouse's matcher found it.
-- Left out: officer_name, officer_designation (the signing official; not needed),
-- responsive_names_raw (the other bidders), supplier_address, signed_same_person* and the other
-- compliance answers (the warehouse's own reading, not shown), fields, extra, list_row (the page
-- again), the fetch bookkeeping. The supplier is shown only when the name reads as a firm.
select record_id, ministry, agency, pe_name, pe_code, pe_district, award_for, invitation_ref,
       procurement_method, tendering_method, budget_source, development_partner, project_code,
       project_name, package_no, package_name, advertisement_date, noa_date,
       contract_signing_date, completion_date, tenders_sold, tenders_received,
       tenders_responsive, contract_description, value_amount, value_currency, value_bdt,
       supplier_name, delivery_location, embedded_tender_id, detail_url, quality_flags,
       first_seen, fetched_at
from public.bppa_contract_award
