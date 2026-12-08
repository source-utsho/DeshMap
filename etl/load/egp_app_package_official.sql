create table src_next.egp_app_package_official (
  id               bigint not null,
  procuring_entity text,
  signed_by        text
);
comment on table src_next.egp_app_package_official is
  'The two officials printed on an APP package page, by the same id as egp_app_plan_line (warehouse public.egp_app_package). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_app_package_official add primary key (id);
analyze src_next.egp_app_package_official;
