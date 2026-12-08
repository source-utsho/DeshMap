-- e-GP contract management (eCMS) list, one row per harvested line.
-- Dropped: source_file, source_sha1, source_sha256, raw_path (bookkeeping).
select line_no, cms_ref, tender_id, tenderer_id, pe_office, nature, proc_type,
       procurement_method, package, supplier, contract_amount_bdt, contract_start,
       contract_end, dates_raw, status, is_exception_method, loaded_at
from public.egp_cms_contract
