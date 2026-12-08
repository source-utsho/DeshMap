create table src_next.egp_debarments (
  id           integer not null,
  firm         text,
  firm_norm    text,
  country      text,
  address      text,
  area         text,
  debar_period text,
  debar_from   date,
  debar_to     date,
  debarred_by  text,
  reason       text,
  status_tab   text,
  scraped_at   timestamptz,
  first_seen   timestamptz,
  last_seen    timestamptz,
  source       text
);
comment on table src_next.egp_debarments is
  'e-GP debarment list as scraped, Live and Archive tabs, history kept (warehouse public.egp_debarments). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_debarments add primary key (id);
create index on src_next.egp_debarments (firm_norm);
analyze src_next.egp_debarments;
