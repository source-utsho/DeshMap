create table src_next.bppa_noa (
  noa_id integer not null, ministry text, agency text, ref_no text, title text,
  reference_description text, consultant_name text, publication_date date, file_url text,
  file_kind text, text_class text, form_code text, tenders_received integer,
  successful_tenderer text, accepted_price_amount numeric, accepted_price_currency text,
  report_noa_date date, report_package_no text, report_pe_name text, letter_value_amount numeric,
  embedded_tender_id bigint, first_seen timestamptz, parsed_at timestamptz
);
comment on table src_next.bppa_noa is
  'BPPA award notices (NOA letters, Schedule 9 reports), never the text (warehouse public.bppa_award_notice). Round 2, R1: kind bppa_noa.';
-- @after-copy
alter table src_next.bppa_noa add primary key (noa_id);
analyze src_next.bppa_noa;
