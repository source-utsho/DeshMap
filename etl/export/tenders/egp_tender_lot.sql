-- Hourly: all lots of the tenders just exported (:ids, primary-key lookups) plus lots captured
-- since the lot high-water mark (:since; no index on captured_at, 66 MB heap, 0.2 s scan).
select tender_id, lot_index, lot_no, identification, location, security_bdt, security_usd,
       tentative_start, tentative_completion, captured_at
from public.egp_tender_lot
where tender_id = any(:'ids'::bigint[])
   or captured_at > :'since'::timestamptz
