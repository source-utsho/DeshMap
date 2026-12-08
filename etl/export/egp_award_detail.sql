-- Award page, one row per tender_id. Base table; noa_date / signing_date are text and are
-- parsed in DeshMap (generated columns noa_on, signed_on).
-- Dropped: bo_company_name, bo_status (beneficial-owner block: never exported, DATA.md s.2),
-- raw_sha256, raw_path, capture_source (bookkeeping).
select tender_id, procuring_entity, award_for, project_name, package_no, package_name,
       noa_date, signing_date, tenders_sold, tenders_received, tenders_responsive,
       contract_value_taka, supplier, supplier_location, authorised_officer,
       officer_designation, tenderer_id, procurement_method, captured_at
from public.egp_award_detail
