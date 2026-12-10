-- The awarded bidder(s) of each World Bank award notice (wb_award_bidder, role 'awarded'): the
-- winning firm is published (docs/DATA.md §2). Not the evaluated or rejected bidders, not
-- addresses, not reasons. The build shows the name only when it reads as a firm.
select notice_id, ordinal, egp_tenderer_id, name, evaluated_price, currency
from public.wb_award_bidder
where role = 'awarded'
