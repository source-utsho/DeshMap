-- AIIB and IsDB contract award notices for Bangladesh. Round 2, R1: record kind mdb_award
-- (MN-<bank>-<key>). Left out: contractor_address (not needed), raw (the page again),
-- document_urls (links to the bank's documents; page_url is kept).
select notice_key, bank, notice_date, country, project_code, project_name, sector,
       notice_type, contract_ref, description, contractor_name, contractor_country,
       contract_price_raw, contract_price, contract_currency, signing_date, page_url,
       parse_status, n_bidders, first_seen, fetched_at
from public.mdb_award_notice
