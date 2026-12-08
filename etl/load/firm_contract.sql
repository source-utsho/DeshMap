create table src_next.firm_contract (
  contract_id         integer not null,
  tender_id           bigint not null,
  pkg_lot_id          bigint not null,
  award_for           text,
  procurement_method  text,
  ministry            text,
  procuring_entity    text,
  district            text,
  title               text,
  signing_date        date,
  value_taka          bigint,
  contractor          text,
  contractor_key      text,
  contractor_location text,
  tenders_received    integer,
  tenders_responsive  integer,
  tenderer_id         bigint,
  link_basis          text,
  link_confidence     numeric,
  experience_status   text,
  observed_at         timestamptz
);
comment on table src_next.firm_contract is
  'One row per contract with the winning firm linked to an e-GP tenderer account where possible (warehouse public.firm_contract, built nightly). The firm identity. See docs/SOURCE.md.';
-- @after-copy
alter table src_next.firm_contract add primary key (contract_id);
create index on src_next.firm_contract (tenderer_id) where tenderer_id is not null;
create index on src_next.firm_contract (contractor_key);
create index on src_next.firm_contract (tender_id);
analyze src_next.firm_contract;
