-- Every spelling printed for a tenderer account, with the shared name key. Nothing dropped.
select tenderer_id, name, firm_key, award_pages, cms_contracts, experience_certificates, wb_bids
from core.firm_name
