create table src_next.egp_contracts (
  id                 integer not null,
  pkg_lot_id         bigint,
  tender_id          bigint,
  ministry           text,
  ref_title          text,
  title              text,
  procuring_entity   text,
  procurement_method text,
  district           text,
  canon_district     text,
  signing_date       date,
  contractor         text,
  value_crore        numeric(16,4),
  value_taka         bigint,
  value_raw          text,
  value_entry_unit   text,
  value_confidence   text,
  detail_url         text,
  project_code       text,
  project_name       text,
  source_of_funds    text,
  scraped_at         timestamp   -- Dhaka wall-clock time, no zone (see docs/SOURCE.md)
);
comment on table src_next.egp_contracts is
  'e-GP awarded-contracts list, one row per pkg_lot_id (warehouse public.egp_contracts). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_contracts add primary key (id);
create unique index on src_next.egp_contracts (pkg_lot_id);
create index on src_next.egp_contracts (tender_id);
analyze src_next.egp_contracts;
