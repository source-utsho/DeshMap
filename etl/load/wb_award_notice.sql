create table src_next.wb_award_notice (
  notice_id text not null, notice_date date, project_id text, project_name text,
  bid_reference_no text, bid_description text, procurement_group text,
  procurement_method_code text, currency text, signed_price numeric, signed_price_bdt numeric,
  n_evaluated integer, n_rejected integer, fetched_at timestamptz
);
comment on table src_next.wb_award_notice is
  'World Bank contract award notices for Bangladesh, without the notice text (warehouse public.wb_award_notice). Round 2, R1: kind wb_award.';
-- @after-copy
alter table src_next.wb_award_notice add primary key (notice_id);
analyze src_next.wb_award_notice;
