create table src_next.ecnec_project_approval (
  record_id text not null, go_number text, title text, project_name text, is_revision boolean,
  revision_ordinal integer, published_date date, pdf_url text, detail_url text, fetched_at timestamptz
);
comment on table src_next.ecnec_project_approval is
  'ECNEC project approvals (warehouse public.ecnec_project_approval). Round 2, R1: kind ecnec_approval.';
-- @after-copy
alter table src_next.ecnec_project_approval add primary key (record_id);
analyze src_next.ecnec_project_approval;
