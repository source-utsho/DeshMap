-- Foreign-aided projects in ERD's Aid Information Management System (snapshot June 2026).
-- Round 2, R1: record kind aid_project (ER-<aims_id>), only projects a government agency
-- executes and that are not about elections (12_sources.sql). From record only the description,
-- the sectors and the page address; commitment and disbursement tables per donor stay out.
-- Left out: source_path, source_sha256, row_no (bookkeeping).
select aims_id, title, managing_dp, project_no, iati_identifier, status, period_text,
       project_cost_usd, total_commitment_usd, total_disbursement_usd, donors,
       executing_agencies, districts, record ->> 'description' as description,
       record -> 'sectors' as sectors, record ->> 'url' as url, loaded_at
from public.aims_project
