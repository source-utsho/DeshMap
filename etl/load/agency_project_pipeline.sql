create table src_next.agency_project_pipeline (
  source text not null, row_no integer not null, agency text, authority text, section text,
  kind text, status text, item_name text, period text, location text, detail text,
  amount_raw text, source_url text, fetched_at timestamptz
);
comment on table src_next.agency_project_pipeline is
  'Agency project lists, projects and components (warehouse public.agency_project_pipeline). Round 2, R1: kind agency_project.';
-- @after-copy
alter table src_next.agency_project_pipeline add primary key (source, row_no);
analyze src_next.agency_project_pipeline;
