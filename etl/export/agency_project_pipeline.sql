-- Agency project lists (BWDB, CAAB, BIWTA, BMDF, BBA, BARD, BMDA): projects and project
-- components only (activity summaries and the BWDB report registry are not works). Amounts as
-- printed. Round 2, R1: record kind agency_project (AP-<12 hex>).
select source, row_no, agency, authority, section, kind, status, item_name, period, location,
       detail, amount_raw, source_url, fetched_at
from public.agency_project_pipeline
where kind in ('project', 'component')
