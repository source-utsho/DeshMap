-- Hourly: the officials of the same plan packages as tenders/egp_app_plan_line.sql.
select id, procuring_entity, signed_by
from public.egp_app_package
where app_id = any(:'app_ids'::text[])
