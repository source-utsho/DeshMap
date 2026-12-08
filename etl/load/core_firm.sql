create table src_next.core_firm (
  tenderer_id             bigint not null,
  name                    text,
  spellings               integer,
  award_pages             integer,
  cms_contracts           integer,
  experience_certificates integer,
  wb_bids                 integer,
  sources                 integer,
  built_at                timestamptz
);
comment on table src_next.core_firm is
  'One row per e-GP tenderer account a source prints, with its most printed name (warehouse core.firm, built nightly). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.core_firm add primary key (tenderer_id);
analyze src_next.core_firm;
