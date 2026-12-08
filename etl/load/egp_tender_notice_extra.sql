create table src_next.egp_tender_notice_extra (
  tender_id            bigint not null,
  division             text,
  procurement_type     text,
  invitation_for       text,
  tender_status        text,
  budget_type          text,
  development_partner  text,
  doc_last_selling     text,
  pre_meeting_start    text,
  pre_meeting_end      text,
  security_last_date   text,
  security_office      text,
  security_valid_upto  text,
  tender_valid_upto    text,
  document_available   text,
  document_fees        text,
  official_name        text,
  official_designation text,
  official_address     text,
  official_phone       text,
  official_fax         text,
  official_email       text,
  extracted_at         timestamptz not null,
  -- parsed from the printed text; Dhaka wall-clock time
  doc_last_selling_at  timestamp generated always as (src.egp_text_timestamp(doc_last_selling)) stored,
  pre_meeting_start_at timestamp generated always as (src.egp_text_timestamp(pre_meeting_start)) stored,
  pre_meeting_end_at   timestamp generated always as (src.egp_text_timestamp(pre_meeting_end)) stored,
  security_last_at     timestamp generated always as (src.egp_text_timestamp(security_last_date)) stored,
  security_valid_on    date generated always as (src.egp_text_date(security_valid_upto)) stored,
  tender_valid_on      date generated always as (src.egp_text_date(tender_valid_upto)) stored
);
comment on table src_next.egp_tender_notice_extra is
  'Further fields of the tender notice page, one row per tender_id (warehouse public.egp_tender_notice_extra). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_tender_notice_extra add primary key (tender_id);
create index on src_next.egp_tender_notice_extra (extracted_at);
analyze src_next.egp_tender_notice_extra;
