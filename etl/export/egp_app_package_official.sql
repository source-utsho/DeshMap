-- The two officials printed on an APP package page (allowed by DATA.md section 2: officials on
-- plan pages are shown as published). Same id as egp_app_plan_line.
-- Only these three columns are taken from the base table; everything else comes from the view.
select id, procuring_entity, signed_by
from public.egp_app_package
