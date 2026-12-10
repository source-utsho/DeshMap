create table src_next.bppa_contract_award (
  record_id integer not null, ministry text, agency text, pe_name text, pe_code text,
  pe_district text, award_for text, invitation_ref text, procurement_method text,
  tendering_method text, budget_source text, development_partner text, project_code text,
  project_name text, package_no text, package_name text, advertisement_date date, noa_date date,
  contract_signing_date date, completion_date date, tenders_sold integer, tenders_received integer,
  tenders_responsive integer, contract_description text, value_amount numeric,
  value_currency text, value_bdt numeric, supplier_name text, delivery_location text,
  embedded_tender_id bigint, detail_url text, quality_flags text[], first_seen timestamptz,
  fetched_at timestamptz
);
comment on table src_next.bppa_contract_award is
  'BPPA contract award reports, open columns (warehouse public.bppa_contract_award). Round 2, R1: kind bppa_award.';
-- @after-copy
alter table src_next.bppa_contract_award add primary key (record_id);
analyze src_next.bppa_contract_award;
