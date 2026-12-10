-- One row per 9-digit ADP project code (engine build): names and district as listed. Round 2,
-- R1: names for adp_project records whose allocation row has none.
select code, name_en, name_bn, alloc_lakh, district, source, updated_at
from public.project_master
