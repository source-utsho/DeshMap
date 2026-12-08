-- One row per e-GP tenderer account whose id a source prints, with its most printed name.
-- Firm names and counts only; nothing about owners exists in this table. Nothing dropped.
select tenderer_id, name, spellings, award_pages, cms_contracts, experience_certificates,
       wb_bids, sources, built_at
from core.firm
