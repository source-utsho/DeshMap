create table src_next.relief_orders (
  id integer not null, program text, title text, order_date text, fiscal_year text, pdf_url text,
  detail_url text, districts_mentioned text[], upazilas_mentioned text[], scraped_at timestamptz
);
comment on table src_next.relief_orders is
  'DDM relief allocation orders, index only, without the text (warehouse public.relief_orders). Round 2, R1: kind relief_order.';
-- @after-copy
alter table src_next.relief_orders add primary key (id);
analyze src_next.relief_orders;
