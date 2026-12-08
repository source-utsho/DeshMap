-- Tender status, one row per tender_id, from the view egp_tender_export (1.6 s for all rows).
-- Only the five columns the view adds to egp_tender_detail are taken; everything else on the
-- view is already in egp_tender_detail.
select tender_id, district_canonical, status, cancelled_at, last_observed_at
from public.egp_tender_export
