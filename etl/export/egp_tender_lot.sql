-- Lots of a tender notice, one row per tender_id + lot_index. Nothing dropped.
select tender_id, lot_index, lot_no, identification, location, security_bdt, security_usd,
       tentative_start, tentative_completion, captured_at
from public.egp_tender_lot
