-- Awarded-contracts list, one row per pkg_lot_id (id is the warehouse's own key and the
-- record_id used by work_location).
-- Dropped: project_code_checked_at (bookkeeping of a back-fill job).
select id, pkg_lot_id, tender_id, ministry, ref_title, title, procuring_entity,
       procurement_method, district, canon_district, signing_date, contractor, value_crore,
       value_taka, value_raw, value_entry_unit, value_confidence, detail_url, project_code,
       project_name, source_of_funds, scraped_at
from public.egp_contracts
