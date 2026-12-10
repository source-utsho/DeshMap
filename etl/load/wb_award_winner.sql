create table src_next.wb_award_winner (
  notice_id text not null, ordinal integer not null, egp_tenderer_id bigint, name text,
  evaluated_price numeric, currency text
);
comment on table src_next.wb_award_winner is
  'Awarded bidders of World Bank award notices (warehouse public.wb_award_bidder, role awarded; name, e-GP id, price only). Round 2, R1.';
-- @after-copy
alter table src_next.wb_award_winner add primary key (notice_id, ordinal);
analyze src_next.wb_award_winner;
