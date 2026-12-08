create table src_next.egp_tender_status (
  tender_id          bigint not null,
  district_canonical text,
  status             text,
  cancelled_at       timestamptz,
  last_observed_at   timestamptz
);
comment on table src_next.egp_tender_status is
  'Status of each tender (observed_live / cancelled / unobserved) from the warehouse view egp_tender_export. See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_tender_status add primary key (tender_id);
analyze src_next.egp_tender_status;
