create table src_next.core_firm_name (
  tenderer_id             bigint not null,
  name                    text not null,
  firm_key                text,
  award_pages             integer,
  cms_contracts           integer,
  experience_certificates integer,
  wb_bids                 integer
);
comment on table src_next.core_firm_name is
  'Every spelling printed for a tenderer account, with the shared name key (warehouse core.firm_name, built nightly). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.core_firm_name add primary key (tenderer_id, name);
create index on src_next.core_firm_name (firm_key);
analyze src_next.core_firm_name;
