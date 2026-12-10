create table src_next.ddm_local_orders (
  id integer not null, office_type text, district text, upazila text, portal text, title text,
  program text, is_relief boolean, publish_date text, pdf_url text, detail_url text,
  scraped_at timestamptz
);
comment on table src_next.ddm_local_orders is
  'Notices of district relief and upazila PIO offices (warehouse public.ddm_local_orders). Round 2, R1: kind relief_local.';
-- @after-copy
alter table src_next.ddm_local_orders add primary key (id);
analyze src_next.ddm_local_orders;
