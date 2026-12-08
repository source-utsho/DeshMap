-- Award-page fields egp_award_detail does not keep, one row per tender_id; work_location is
-- the office's own free text about the place of work.
-- Dropped: raw_sha256, raw_path, reader_version (bookkeeping).
select tender_id, ministry, agency, pe_code, pe_district, invitation_ref, budget_source,
       development_partner, project_code, advertisement_text, advertisement_at,
       planned_start_text, planned_start, planned_completion_text, planned_completion,
       completion_label, contract_no, contract_description, work_location, jv_share,
       perf_security_in_time, signed_in_time, template, matches_detail, read_at
from public.egp_award_page_extra
