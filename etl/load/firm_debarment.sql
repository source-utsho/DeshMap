create table src_next.firm_debarment (
  debarment_key text not null,
  source        text,
  firm          text,
  firm_key      text,
  address       text,
  scope         text,
  debar_period  text,
  debar_from    date,
  debar_to      date,
  debarred_by   text,
  reason        text,
  is_active     boolean,
  is_stayed     boolean
);
comment on table src_next.firm_debarment is
  'The warehouse''s cleaned current debarment list with the firm name key (warehouse public.firm_debarment). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.firm_debarment add primary key (debarment_key);
create index on src_next.firm_debarment (firm_key);
analyze src_next.firm_debarment;
