-- AIIB's list of every contract it financed in Bangladesh (2016 on), US$ million. Round 2, R1:
-- record kind aiib_contract (MC-<hex>-<n>). Left out: source_sha256 (bookkeeping).
select row_key, bank, project_number, member, project_name, sector, financing_type,
       standalone_cofinanced, contract_number, contract_description, procurement_category,
       procurement_method, review_type, supplier_name, supplier_origin, value_usd_million,
       year_reported, n_contracts, source_url, loaded_at
from public.mdb_contract
