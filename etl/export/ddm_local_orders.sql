-- Notices of district relief (DRRO) and upazila project implementation (PIO) offices: office,
-- title, programme, date, PDF link. Round 2, R1: record kind relief_local (DL-<id>).
-- Left out: detail_id, doc_key, text_status (bookkeeping).
select id, office_type, district, upazila, portal, title, program, is_relief, publish_date,
       pdf_url, detail_url, scraped_at
from public.ddm_local_orders
