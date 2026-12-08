-- e-GP debarment list as scraped (Live + Archive tabs), old rows kept as history.
-- Nothing dropped.
select id, firm, firm_norm, country, address, area, debar_period, debar_from, debar_to,
       debarred_by, reason, status_tab, scraped_at, first_seen, last_seen, source
from public.egp_debarments
