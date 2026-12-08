-- Experience certificates built by the warehouse from the eCMS corpus, one per contract with a
-- tenderer id; adds certificate number and issue date to egp_cms_contract. Nothing dropped.
select experience_id, certificate_no, issued_on, tender_id, tenderer_id, supplier,
       supplier_key, procuring_entity, ministry, nature, proc_type, procurement_method,
       package, contract_amount_bdt, start_date, end_date, status, is_exception_method,
       corpus_captured_at
from public.egp_experience
