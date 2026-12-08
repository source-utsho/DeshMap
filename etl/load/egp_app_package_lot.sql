create table src_next.egp_app_package_lot (
  id              bigint not null,
  app_id          text,
  pkg_id          text,
  pkg_type        text,
  lot_seq         integer,
  lot_no          text,
  lot_description text,
  qty             numeric,
  unit            text,
  est_cost_taka   numeric,
  row_key         text,
  loaded_at       timestamptz
);
comment on table src_next.egp_app_package_lot is
  'Lots of an APP package: description, quantity, unit, estimate (warehouse public.egp_app_package_lot). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_app_package_lot add primary key (id);
create index on src_next.egp_app_package_lot (app_id, pkg_id, pkg_type);
analyze src_next.egp_app_package_lot;
