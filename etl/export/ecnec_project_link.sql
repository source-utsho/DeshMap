-- ECNEC approval -> ADP project code, by the warehouse's exact Bangla name match (never fuzzy).
select record_id, project_code, match_source, updated_at
from public.ecnec_project_link
