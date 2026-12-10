-- ECNEC project approvals (Planning Division GO letters): GO number, title, project name,
-- revision, date, links. Round 2, R1: record kind ecnec_approval (E-<record_id>).
select record_id, go_number, title, project_name, is_revision, revision_ordinal,
       published_date, pdf_url, detail_url, fetched_at
from public.ecnec_project_approval
