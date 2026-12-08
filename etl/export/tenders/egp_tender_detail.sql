-- Hourly: tender notices captured since the high-water mark (:since, already moved back by
-- the overlap). Same columns as etl/export/egp_tender_detail.sql.
-- egp_tender_detail has NO index on captured_at (checked in pg_indexes, 9 Dec 2026), so this
-- is a sequential scan of the 376 MB heap: 0.2 s measured. A filter on the primary key
-- (tender_id > last) would be cheaper still but would miss notices captured again after an
-- amendment, so captured_at is the cheapest filter that is safe.
select tender_id, ministry, organization, procuring_entity_code, procurement_nature, event_type,
       procurement_method, source_of_funds, project_code, project_name, app_id, invitation_ref,
       package, category, brief_description, evaluation_type, eligibility, official_name,
       city, thana, district, publication_date, closing_date, opening_date, amendment_text,
       document_price, mode_of_payment, captured_at
from public.egp_tender_detail
where captured_at > :'since'::timestamptz
