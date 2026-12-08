create table src_next.portal_local_work (
  level                text,
  host                 text,
  portal_name          text,
  page_url             text,
  standard_header      boolean,
  is_header_repeat     boolean,
  serial_text          text,
  title                text,
  description          text,
  files_text           text,
  allocation_taka_text text,
  allocation_other     text,
  allocation_taka      numeric,
  start_text           text,
  end_text             text,
  ward                 text,
  updated_text         text,
  progress_text        text,
  status_text          text,
  project_name         text,
  source_path          text not null,
  row_no               integer not null,
  loaded_at            timestamptz,
  start_on             date generated always as (src.bn_text_date(start_text)) stored,
  end_on               date generated always as (src.bn_text_date(end_text)) stored
);
comment on table src_next.portal_local_work is
  'Works listed on union and upazila portal project pages, one row per listed line, Bangla as printed (warehouse public.portal_local_work, a June 2026 snapshot). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.portal_local_work add primary key (source_path, row_no);
create index on src_next.portal_local_work (host);
analyze src_next.portal_local_work;
