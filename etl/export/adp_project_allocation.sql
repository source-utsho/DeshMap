-- ADP 2026-27 project allocations (engine build from the ADP 2026-27 book; ministry and agency
-- recovered from last year's IMED lists). Round 2, R1: record kind adp_project (A-<code>).
-- All columns are published budget figures; none is personal.
select fiscal_year, project_code, ministry_division, implementing_agency, ministry_source,
       project_name_en, project_name_bn, funding_source, allocation_total_taka,
       allocation_gob_taka, allocation_project_aid_taka, in_project_master, source_doc,
       source_page, updated_at
from public.adp_project_allocation
