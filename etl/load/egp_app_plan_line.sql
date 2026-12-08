create table src_next.egp_app_plan_line (
  id                      bigint not null,
  app_id                  text,
  pkg_id                  text,
  pkg_type                text,
  office_id               integer,
  ministry                text,
  division                text,
  organization            text,
  pe_office               text,
  project_name            text,
  app_code                text,
  financial_year          text,
  budget_type             text,
  advance_procurement_app text,
  district                text,
  procurement_nature      text,
  emergency_type          text,
  advance_procurement_pkg text,
  package_no              text,
  package_description     text,
  category                text,
  approving_authority     text,
  pq_requires             text,
  procurement_method      text,
  procurement_type        text,
  package_type            text,
  source_of_fund          text,
  development_partners    text,
  est_cost_taka           numeric,
  days_to_signing         integer,
  date_advertisement      date,
  date_submission         date,
  date_opening            date,
  date_evaluation_report  date,
  date_approval_award     date,
  date_noa                date,
  date_signing            date,
  date_completion         date,
  n_lots                  integer,
  is_partial              boolean,
  row_key                 text,
  loaded_at               timestamptz
);
comment on table src_next.egp_app_plan_line is
  'Planned procurement packages (Annual Procurement Plan), one row per package (warehouse view public.egp_app_plan_line over egp_app_package). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_app_plan_line add primary key (id);
create index on src_next.egp_app_plan_line (app_id);
create unique index on src_next.egp_app_plan_line (app_id, pkg_id, pkg_type);
analyze src_next.egp_app_plan_line;
