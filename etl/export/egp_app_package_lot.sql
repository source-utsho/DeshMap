-- Lots of an APP package, one row per app_id + pkg_id + pkg_type + lot_seq. Nothing dropped.
select id, app_id, pkg_id, pkg_type, lot_seq, lot_no, lot_description, qty, unit,
       est_cost_taka, row_key, loaded_at
from public.egp_app_package_lot
