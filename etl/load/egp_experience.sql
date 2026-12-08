create table src_next.egp_experience (
  experience_id       text not null,
  certificate_no      text,
  issued_on           date,
  tender_id           bigint,
  tenderer_id         bigint not null,
  supplier            text,
  supplier_key        text,
  procuring_entity    text,
  ministry            text,
  nature              text,
  proc_type           text,
  procurement_method  text,
  package             text,
  contract_amount_bdt numeric,
  start_date          date,
  end_date            date,
  status              text,
  is_exception_method boolean not null,
  corpus_captured_at  timestamptz not null
);
comment on table src_next.egp_experience is
  'e-GP experience certificates, one per eCMS contract that names a tenderer (warehouse public.egp_experience, built nightly). See docs/SOURCE.md.';
-- @after-copy
alter table src_next.egp_experience add primary key (experience_id);
create index on src_next.egp_experience (tender_id);
create index on src_next.egp_experience (tenderer_id);
analyze src_next.egp_experience;
