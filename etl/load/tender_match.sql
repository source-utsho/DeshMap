create table src_next.tender_match (
  source text not null, source_key text not null, tender_id bigint, tier text
);
comment on table src_next.tender_match is
  'World Bank notice / BPPA report -> e-GP tender, usable matches only (warehouse core.tender_match). Round 2, R1.';
-- @after-copy
create index on src_next.tender_match (source, source_key);
analyze src_next.tender_match;
