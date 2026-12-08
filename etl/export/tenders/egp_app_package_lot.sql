-- Hourly: lots of the same plan packages, by the index on (app_id, pkg_id).
select id, app_id, pkg_id, pkg_type, lot_seq, lot_no, lot_description, qty, unit,
       est_cost_taka, row_key, loaded_at
from public.egp_app_package_lot
where app_id = any(:'app_ids'::text[])
