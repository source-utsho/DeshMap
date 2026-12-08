-- Tender notices, one row per tender_id. Base table, not the _dated view: the three text dates
-- are parsed again in DeshMap (generated columns in etl/load/egp_tender_detail.sql).
-- Dropped: raw_sha256, raw_bytes, capture_source (bookkeeping of the collector, not facts).
select tender_id, ministry, organization, procuring_entity_code, procurement_nature, event_type,
       procurement_method, source_of_funds, project_code, project_name, app_id, invitation_ref,
       package, category, brief_description, evaluation_type, eligibility, official_name,
       city, thana, district, publication_date, closing_date, opening_date, amendment_text,
       document_price, mode_of_payment, captured_at
from public.egp_tender_detail
