create table src_next.egp_award_page_extra (
  tender_id               bigint not null,
  ministry                text,
  agency                  text,
  pe_code                 text,
  pe_district             text,
  invitation_ref          text,
  budget_source           text,
  development_partner     text,
  project_code            text,
  advertisement_text      text,
  advertisement_at        timestamp,
  planned_start_text      text,
  planned_start           date,
  planned_completion_text text,
  planned_completion      date,
  completion_label        text,
  contract_no             text,
  contract_description    text,
  work_location           text,
  jv_share                text,
  perf_security_in_time   boolean,
  signed_in_time          boolean,
  template                text,
  matches_detail          boolean,
  read_at                 timestamptz not null
);
comment on table src_next.egp_award_page_extra is
  'Award-page fields beyond egp_award_detail, one row per tender_id, including the stated place of work (warehouse public.egp_award_page_extra). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_award_page_extra add primary key (tender_id);
analyze src_next.egp_award_page_extra;
