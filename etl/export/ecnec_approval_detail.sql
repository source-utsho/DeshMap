-- Figures read (OCR) from each ECNEC approval PDF, with the reader's gate failures: a figure is
-- used only when no gate failure concerns it (20_record via 12_sources.sql).
-- Left out: pages, parser_version, fetched_at (bookkeeping).
select record_id, meeting_date, cost_unit_raw, total_cost_taka, gob_taka, project_aid_taka,
       own_fund_taka, funder_raw, start_month, end_month, implementing_agency, gate_failures,
       ocr_mean_conf, parsed_at
from public.ecnec_approval_detail
