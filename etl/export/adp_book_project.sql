-- ADP and RADP books FY2020-21 to FY2025-26 (Planning Commission), project rows with a 9-digit
-- code only: sub-totals are sums, components are parts of a project, and a row without a code
-- cannot be keyed. Money in lakh taka as printed. project_name_raw is the name as the book's font
-- prints it (some conjuncts are private-use characters): it is not shown, only read for the
-- approved period "(dd/mm/yyyy - dd/mm/yyyy)" it carries. Round 2, R1: kind adp_project.
-- Left out: source_path, source_sha256, reader_version (bookkeeping).
select book_fy, book_kind, book_edition, seq, page, serial, project_code, project_name_raw,
       financing_source_raw, sector_raw, agency_raw, project_status, approval_stage_raw,
       project_cost_lakh, project_cost_pa_lakh, cum_exp_as_of, cum_exp_total_lakh,
       alloc_label, alloc_lakh, alloc_pa_lakh, alloc_revenue_lakh, alloc_capital_lakh,
       other_alloc_label, other_alloc_lakh, from_total_line
from public.adp_book_project
where row_type = 'project' and project_code ~ '^[0-9]{9}$'
