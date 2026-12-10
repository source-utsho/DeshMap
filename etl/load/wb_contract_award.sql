create table src_next.wb_contract_award (
  contr_id text not null, project_id text, project_name text, contract_ref text, description text,
  signed_on date, no_objection_on date, amount_usd numeric, procurement_group text, method text,
  review_type text, fiscal_year integer, sector text, supplier_names text, supplier_countries text,
  loaded_at timestamptz
);
comment on table src_next.wb_contract_award is
  'World Bank contract awards in Bangladesh (warehouse public.wb_contract_award, without record). Round 2, R1: kind wb_contract.';
-- @after-copy
alter table src_next.wb_contract_award add primary key (contr_id);
analyze src_next.wb_contract_award;
