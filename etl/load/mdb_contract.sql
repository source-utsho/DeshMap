create table src_next.mdb_contract (
  row_key text not null, bank text, project_number text, member text, project_name text,
  sector text, financing_type text, standalone_cofinanced text, contract_number text,
  contract_description text, procurement_category text, procurement_method text, review_type text,
  supplier_name text, supplier_origin text, value_usd_million numeric, year_reported integer,
  n_contracts integer, source_url text, loaded_at timestamptz
);
comment on table src_next.mdb_contract is
  'AIIB contracts financed in Bangladesh (warehouse public.mdb_contract). Round 2, R1: kind aiib_contract.';
-- @after-copy
alter table src_next.mdb_contract add primary key (row_key);
analyze src_next.mdb_contract;
