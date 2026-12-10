-- World Bank contract awards in Bangladesh (prior-reviewed Bank-financed contracts), one row per
-- contract. Round 2, R1: record kind wb_contract (WC-<contr_id>).
-- Left out: record (the API row again; it holds teammemfullname, the Bank staff member's name),
-- source_path, source_sha256, row_no (bookkeeping).
-- supplier_names may name an individual consultant: the build shows a supplier only when the
-- name reads as a firm (etl.firm_name_shown).
select contr_id, project_id, project_name, contract_ref, description, signed_on,
       no_objection_on, amount_usd, procurement_group, method, review_type, fiscal_year, sector,
       supplier_names, supplier_countries, loaded_at
from public.wb_contract_award
