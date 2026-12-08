create table src_next.egp_tender_detail (
  tender_id             bigint not null,
  ministry              text,
  organization          text,
  procuring_entity_code text,
  procurement_nature    text,
  event_type            text,
  procurement_method    text,
  source_of_funds       text,
  project_code          text,
  project_name          text,
  app_id                text,
  invitation_ref        text,
  package               text,
  category              text,
  brief_description     text,
  evaluation_type       text,
  eligibility           text,
  official_name         text,
  city                  text,
  thana                 text,
  district              text,
  publication_date      text,
  closing_date          text,
  opening_date          text,
  amendment_text        text,
  document_price        text,
  mode_of_payment       text,
  captured_at           timestamptz,
  -- parsed from the printed text; Dhaka wall-clock time
  published_at_local    timestamp generated always as (src.egp_text_timestamp(publication_date)) stored,
  closes_at_local       timestamp generated always as (src.egp_text_timestamp(closing_date)) stored,
  opens_at_local        timestamp generated always as (src.egp_text_timestamp(opening_date)) stored,
  document_price_taka   numeric generated always as (src.text_number(document_price)) stored
);
comment on table src_next.egp_tender_detail is
  'e-GP tender notice, one row per tender_id (warehouse public.egp_tender_detail). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_tender_detail add primary key (tender_id);
create index on src_next.egp_tender_detail (app_id) where app_id is not null;
create index on src_next.egp_tender_detail (captured_at);
analyze src_next.egp_tender_detail;
