create table src_next.adp_project_allocation (
  fiscal_year text, project_code text not null, ministry_division text, implementing_agency text,
  ministry_source text, project_name_en text, project_name_bn text, funding_source text,
  allocation_total_taka bigint, allocation_gob_taka bigint, allocation_project_aid_taka bigint,
  in_project_master boolean, source_doc text, source_page integer, updated_at timestamptz
);
comment on table src_next.adp_project_allocation is
  'ADP 2026-27 project allocations (warehouse public.adp_project_allocation). Round 2, R1: kind adp_project. See docs/SOURCE.md.';
-- @after-copy
create index on src_next.adp_project_allocation (project_code);
analyze src_next.adp_project_allocation;
