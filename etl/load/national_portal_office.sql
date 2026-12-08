create table src_next.national_portal_office (
  level            text,
  office_id        text,
  portal_row_id    text not null,
  subdomain        text,
  parent_id        text,
  title_en         text,
  title_bn         text,
  office_type_code text,
  division_bbs     text,
  division_en      text,
  district_bbs     text,
  district_en      text,
  upazila_bbs      text,
  upazila_en       text,
  union_bbs        text,
  union_en         text,
  union_bn         text,
  loaded_at        timestamptz
);
comment on table src_next.national_portal_office is
  'The division, district, upazila and union portal sites listed on bangladesh.gov.bd with their BBS codes (warehouse public.national_portal_office, an 18 Jul 2026 snapshot). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.national_portal_office add primary key (portal_row_id);
create index on src_next.national_portal_office (subdomain);
analyze src_next.national_portal_office;
