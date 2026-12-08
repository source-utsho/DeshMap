create table src_next.egp_award_detail (
  tender_id           bigint not null,
  procuring_entity    text,
  award_for           text,
  project_name        text,
  package_no          text,
  package_name        text,
  noa_date            text,
  signing_date        text,
  tenders_sold        integer,
  tenders_received    integer,
  tenders_responsive  integer,
  contract_value_taka numeric,
  supplier            text,
  supplier_location   text,
  authorised_officer  text,
  officer_designation text,
  tenderer_id         bigint,
  procurement_method  text,
  captured_at         timestamptz,
  noa_on              date generated always as (src.egp_text_date(noa_date)) stored,
  signed_on           date generated always as (src.egp_text_date(signing_date)) stored
);
comment on table src_next.egp_award_detail is
  'e-GP award page, one row per tender_id (warehouse public.egp_award_detail, without the beneficial-owner columns). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_award_detail add primary key (tender_id);
create index on src_next.egp_award_detail (tenderer_id) where tenderer_id is not null;
analyze src_next.egp_award_detail;
