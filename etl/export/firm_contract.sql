-- One row per contract with the winner linked to an e-GP tenderer account where possible:
-- the warehouse's firm identity (tenderer_id, contractor_key) and its corrected value_taka.
-- core.contract_firm is a copy of the identity columns of this table and is not exported.
-- Nothing dropped.
select contract_id, tender_id, pkg_lot_id, award_for, procurement_method, ministry,
       procuring_entity, district, title, signing_date, value_taka, contractor,
       contractor_key, contractor_location, tenders_received, tenders_responsive,
       tenderer_id, link_basis, link_confidence, experience_status, observed_at
from public.firm_contract
