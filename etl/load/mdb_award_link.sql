create table src_next.mdb_award_link (
  source_table text, source_key text, bank text, target_table text, target_key text, tier text,
  how text, n_candidates integer
);
comment on table src_next.mdb_award_link is
  'AIIB / IsDB record -> BPPA report or e-GP award (warehouse public.mdb_award_link, ADB rows left out). Round 2, R1.';
-- @after-copy
create index on src_next.mdb_award_link (source_table, source_key);
analyze src_next.mdb_award_link;
