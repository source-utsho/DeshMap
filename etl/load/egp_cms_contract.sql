create table src_next.egp_cms_contract (
  line_no             integer not null,
  cms_ref             text,
  tender_id           bigint,
  tenderer_id         bigint,
  pe_office           text,
  nature              text,
  proc_type           text,
  procurement_method  text,
  package             text,
  supplier            text,
  contract_amount_bdt numeric,
  contract_start      date,
  contract_end        date,
  dates_raw           text,
  status              text,
  is_exception_method boolean,
  loaded_at           timestamptz not null
);
comment on table src_next.egp_cms_contract is
  'e-GP contract management (eCMS) list, one row per harvested line: start, end, Completed / Ongoing (warehouse public.egp_cms_contract). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_cms_contract add primary key (line_no);
create index on src_next.egp_cms_contract (tender_id);
create index on src_next.egp_cms_contract (tenderer_id);
analyze src_next.egp_cms_contract;
