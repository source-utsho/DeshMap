create table src_next.ecnec_approval_detail (
  record_id text not null, meeting_date date, cost_unit_raw text, total_cost_taka bigint,
  gob_taka bigint, project_aid_taka bigint, own_fund_taka bigint, funder_raw text,
  start_month date, end_month date, implementing_agency text, gate_failures text[],
  ocr_mean_conf double precision, parsed_at timestamptz
);
comment on table src_next.ecnec_approval_detail is
  'Figures read from ECNEC approval PDFs, with gate failures (warehouse public.ecnec_approval_detail). Round 2, R1.';
-- @after-copy
alter table src_next.ecnec_approval_detail add primary key (record_id);
analyze src_next.ecnec_approval_detail;
