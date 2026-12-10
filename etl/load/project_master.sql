create table src_next.project_master (
  code text not null, name_en text, name_bn text, alloc_lakh numeric, district text, source text,
  updated_at timestamptz
);
comment on table src_next.project_master is
  'ADP project registry, one row per 9-digit code (warehouse public.project_master). Round 2, R1.';
-- @after-copy
create index on src_next.project_master (code);
analyze src_next.project_master;
