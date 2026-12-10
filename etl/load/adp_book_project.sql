create table src_next.adp_book_project (
  book_fy text not null, book_kind text not null, book_edition text, seq integer, page integer,
  serial text, project_code text not null, project_name_raw text, financing_source_raw text,
  sector_raw text, agency_raw text, project_status text, approval_stage_raw text,
  project_cost_lakh numeric, project_cost_pa_lakh numeric, cum_exp_as_of text,
  cum_exp_total_lakh numeric, alloc_label text, alloc_lakh numeric, alloc_pa_lakh numeric,
  alloc_revenue_lakh numeric, alloc_capital_lakh numeric, other_alloc_label text,
  other_alloc_lakh numeric, from_total_line boolean
);
comment on table src_next.adp_book_project is
  'ADP / RADP books FY2020-21..2025-26, project rows with a code (warehouse public.adp_book_project; lakh taka). Round 2, R1. See docs/SOURCE.md.';
-- @after-copy
create index on src_next.adp_book_project (project_code);
analyze src_next.adp_book_project;
