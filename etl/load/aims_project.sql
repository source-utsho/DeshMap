create table src_next.aims_project (
  aims_id integer not null, title text, managing_dp text, project_no text, iati_identifier text,
  status text, period_text text, project_cost_usd numeric, total_commitment_usd numeric,
  total_disbursement_usd numeric, donors text, executing_agencies text, districts text,
  description text, sectors jsonb, url text, loaded_at timestamptz
);
comment on table src_next.aims_project is
  'ERD AIMS foreign-aided projects (warehouse public.aims_project; description, sectors and url from record). Round 2, R1: kind aid_project.';
-- @after-copy
alter table src_next.aims_project add primary key (aims_id);
analyze src_next.aims_project;
