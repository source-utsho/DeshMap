create table src_next.mdb_award_notice (
  notice_key text not null, bank text, notice_date date, country text, project_code text,
  project_name text, sector text, notice_type text, contract_ref text, description text,
  contractor_name text, contractor_country text, contract_price_raw text, contract_price numeric,
  contract_currency text, signing_date date, page_url text, parse_status text, n_bidders integer,
  first_seen timestamptz, fetched_at timestamptz
);
comment on table src_next.mdb_award_notice is
  'AIIB and IsDB contract award notices for Bangladesh (warehouse public.mdb_award_notice). Round 2, R1: kind mdb_award.';
-- @after-copy
alter table src_next.mdb_award_notice add primary key (notice_key);
analyze src_next.mdb_award_notice;
