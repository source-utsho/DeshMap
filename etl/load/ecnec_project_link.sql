create table src_next.ecnec_project_link (
  record_id text not null, project_code text, match_source text, updated_at timestamptz
);
comment on table src_next.ecnec_project_link is
  'ECNEC approval -> ADP project code, exact Bangla name match (warehouse public.ecnec_project_link). Round 2, R1.';
-- @after-copy
create index on src_next.ecnec_project_link (record_id);
analyze src_next.ecnec_project_link;
