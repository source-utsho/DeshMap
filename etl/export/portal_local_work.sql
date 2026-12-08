-- Works listed on union and upazila portal pages, one row per listed line (Bangla).
-- Dropped: record (the same cells again as JSON; only the page URL is taken from it),
-- action_text (the label of the "view" link), source_sha256 (bookkeeping).
select level, host, portal_name, record->'page'->>'url' as page_url, standard_header,
       is_header_repeat, serial_text, title, description, files_text, allocation_taka_text,
       allocation_other, allocation_taka, start_text, end_text, ward, updated_text,
       progress_text, status_text, project_name, source_path, row_no, loaded_at
from public.portal_local_work
