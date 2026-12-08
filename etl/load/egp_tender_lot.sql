create table src_next.egp_tender_lot (
  tender_id               bigint not null,
  lot_index               integer not null,
  lot_no                  text,
  identification          text,
  location                text,
  security_bdt            text,
  security_usd            text,
  tentative_start         text,
  tentative_completion    text,
  captured_at             timestamptz not null,
  security_taka           numeric generated always as (src.text_number(security_bdt)) stored,
  tentative_start_on      date generated always as (src.egp_text_date(tentative_start)) stored,
  tentative_completion_on date generated always as (src.egp_text_date(tentative_completion)) stored
);
comment on table src_next.egp_tender_lot is
  'Lots of a tender notice, one row per tender_id + lot_index (warehouse public.egp_tender_lot). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_tender_lot add primary key (tender_id, lot_index);
create index on src_next.egp_tender_lot (captured_at);
analyze src_next.egp_tender_lot;
