-- Location engine: agent-session answers, their audit, and the on/off gate of every method
-- (docs/LOCATE.md). Range 300-349 belongs to location answers and gates (docs/ARCHITECTURE.md
-- "Migrations"). Never edit this file once applied; add a new one.
--
-- Why these live in `app` and not in `gz` or `pub`: `pub` is rebuilt every night and `gz` (the
-- gazetteer) is loaded into a staging schema and swapped in whole at every reload. Answers that
-- agent sessions gave, audits, and the decision that a method has passed its test must survive both,
-- and must keep their history. The nightly build (etl/build/36_locate.sql) reads these tables and
-- never writes them. Rows refer to works by record id (stable across rebuilds), to gazetteer
-- features by their stable feature_id text ('<source>:<source id>'), never by a `pub` or `gz` key,
-- and there is no foreign key into `pub` or `gz` (the swaps refuse to run then).
--
-- Record ids: the prefix is checked as letters only, not as today's T/C/P/L/G, because round 2 adds
-- record kinds with new prefixes (migrations 350-399, docs/DATA.md).

-- ---------------------------------------------------------------------------------------------
-- Answers from agent sessions (docs/LOCATE.md "Method 7"). Each queue item is answered by two
-- sessions with different labels; a site is accepted only when both pick the same candidate on the
-- current input_hash and no answer says none / ambiguous / multi_site (src/lib/loc/decide.ts and
-- the same rule in SQL in step 36). A stale hash (the candidates or the gazetteer changed) is
-- simply not read again.
create table app.loc_answer (
  answer_id        bigint generated always as identity primary key,
  record_id        text not null check (record_id ~ '^[A-Z]{1,3}-[A-Za-z0-9-]{1,40}$'),
  -- md5 of the text fields, the sorted candidates with their names, the gz snapshot date and
  -- LOC_PROMPT_VERSION (scripts/loc-export.ts).
  input_hash       text not null check (input_hash ~ '^[0-9a-f]{32}$'),
  task             text not null check (task in ('site', 'stretch')),
  -- The reader: two answers to one item must carry different labels (e.g. 'a-20261212-0915-003').
  session_label    text not null check (char_length(session_label) between 1 and 80),
  -- site: a candidate's short id ('c' + up to 12 hex digits of a hash of its feature_id, shuffled
  -- per file) or one of the words; stretch: which end of the line is chainage 0.
  pick             text not null check (
                     (task = 'site' and (pick ~ '^c[0-9a-f]{1,12}$' or pick in ('none', 'ambiguous', 'multi_site', 'coarser')))
                     or (task = 'stretch' and pick in ('end1', 'end2', 'unknown'))),
  -- The feature the candidate id stood for, resolved at import; required for a candidate pick.
  feature_id       text check (feature_id ~ '^[a-z][a-z0-9_]*:[^[:space:]]{1,120}$'),
  -- pick = 'coarser': one of the record's known places or their ancestors (checked at import).
  coarser_place_id text check (char_length(coarser_place_id) between 1 and 40),
  reason           text not null check (reason in (
                     -- site
                     'name_and_type_match', 'only_candidate_in_union', 'village_matches', 'two_sources_agree',
                     'type_mismatch', 'road_landmark_not_site', 'names_differ', 'several_alike',
                     -- stretch
                     'meets_higher_class_road', 'end_name_matches', 'ends_unclear')),
  -- At most 200 characters; no coordinates and no URLs (refused by the validator before this).
  note             text check (char_length(note) <= 200),
  model            text not null check (char_length(model) between 1 and 80),
  origin           text not null default 'session' check (origin in ('session', 'api')),
  prompt_version   text not null check (char_length(prompt_version) between 1 and 40),
  created_at       timestamptz not null default now(),
  check ((pick ~ '^c[0-9a-f]{1,12}$') = (feature_id is not null)),
  check ((pick = 'coarser') = (coarser_place_id is not null)),
  unique (record_id, input_hash, task, session_label)
);
create index loc_answer_item on app.loc_answer (record_id, input_hash, task);
comment on table app.loc_answer is 'Location answers from agent sessions (two readers per item); read by etl/build/36_locate.sql (docs/LOCATE.md).';

-- A third session re-judges a sample of accepted decisions (5%, at least 10 per import) from the
-- same facts; its precision per method goes into app.loc_gate_eval.
create table app.loc_audit (
  audit_id       bigint generated always as identity primary key,
  record_id      text not null check (record_id ~ '^[A-Z]{1,3}-[A-Za-z0-9-]{1,40}$'),
  input_hash     text not null check (input_hash ~ '^[0-9a-f]{32}$'),
  task           text not null check (task in ('site', 'stretch')),
  -- The method whose decision is audited (agent_site, gazetteer_a, ...); app.loc_gate is created
  -- below, so the foreign key is added after it.
  method         text not null,
  auditor        text not null check (char_length(auditor) between 1 and 80),
  verdict        text not null check (verdict in ('right', 'wrong', 'unsure')),
  note           text check (char_length(note) <= 200),
  model          text check (char_length(model) between 1 and 80),
  created_at     timestamptz not null default now(),
  unique (record_id, input_hash, task, auditor)
);
comment on table app.loc_audit is 'Independent audits of accepted location decisions (right / wrong / unsure).';

-- ---------------------------------------------------------------------------------------------
-- Gates (docs/LOCATE.md "Gates"). One row per method; step 36 produces rows for a method only
-- while it is enabled. A method can be enabled only on a passing measurement: the trigger below
-- refuses anything else, so "a method that fails its gate produces nothing" holds in the database.
create table app.loc_gate (
  method        text primary key check (method ~ '^[a-z][a-z0-9_]{1,40}$'),
  -- The method's number in docs/LOCATE.md (0 typed coordinates ... 8 citizen confirmation).
  method_no     smallint not null check (method_no between 0 and 8),
  enabled       boolean not null default false,
  -- The bar it must meet, as written in docs/LOCATE.md, e.g.
  -- {"within_m":150,"precision":0.97,"wilson_lo":0.95,"n_min":300}.
  threshold     jsonb not null,
  -- The measurement the current state rests on.
  last_eval_id  bigint,
  changed_at    timestamptz not null default now(),
  changed_by    text not null check (char_length(changed_by) between 1 and 80),
  note          text check (char_length(note) <= 500)
);
comment on table app.loc_gate is 'On/off gate per location method; enabled only on a passing app.loc_gate_eval (docs/LOCATE.md).';

-- Every measurement of a method (scripts/loc-eval.ts, audits, hand reads), kept for the record.
create table app.loc_gate_eval (
  eval_id       bigint generated always as identity primary key,
  method        text not null references app.loc_gate (method),
  measured_at   timestamptz not null default now(),
  -- What it was measured on: 'typed_pin_backtest', 'fixture:site_phrase_holdout', 'audit_200',
  -- 'osm_vs_lged_edu', 'stretch_vs_typed_pin', 'agent_agreement', ...
  test_set      text not null check (char_length(test_set) between 1 and 80),
  n_eval        integer not null check (n_eval >= 0),
  n_hit         integer not null check (n_hit between 0 and n_eval),
  precision     numeric(6, 5) check (precision between 0 and 1),
  wilson_lo     numeric(6, 5) check (wilson_lo between 0 and 1),
  median_err_m  numeric(10, 1) check (median_err_m >= 0),
  -- Share of the disagreement checks (typed vs matched > 500 m, one core to two features, readers apart).
  disagreement  numeric(6, 5) check (disagreement between 0 and 1),
  passed        boolean not null,
  -- pub.build_info of the build measured, the gz snapshot, the git commit.
  build_ref     text check (char_length(build_ref) <= 80),
  detail        jsonb,
  note          text check (char_length(note) <= 500)
);
create index loc_gate_eval_method on app.loc_gate_eval (method, measured_at desc);
comment on table app.loc_gate_eval is 'Measurements behind the location gates: test set, counts, precision, Wilson lower bound, pass or fail.';

alter table app.loc_gate
  add constraint loc_gate_last_eval foreign key (last_eval_id) references app.loc_gate_eval (eval_id);
alter table app.loc_audit
  add constraint loc_audit_method foreign key (method) references app.loc_gate (method);

create function app.loc_gate_guard() returns trigger language plpgsql as $$
declare
  ev record;
begin
  if new.enabled then
    select method, passed into ev from app.loc_gate_eval where eval_id = new.last_eval_id;
    if not found or ev.method <> new.method or not ev.passed then
      raise exception 'loc_gate: % can be enabled only on a passing measurement of itself (last_eval_id %)',
        new.method, coalesce(new.last_eval_id::text, 'null');
    end if;
  end if;
  new.changed_at := now();
  return new;
end $$;
create trigger loc_gate_guard before insert or update on app.loc_gate
  for each row execute function app.loc_gate_guard();

-- Every method starts closed. Thresholds are the starting bars of docs/LOCATE.md; a later
-- migration in this range changes one if the owner or a measurement says so.
insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('typed_coords',       0, '{"test":"fixture:typed_gps_labels","parser_precision":0.99,"then":"existing pin checks"}', 'migration 300', 'coordinates typed in titles that the warehouse missed'),
  ('road_cited',         1, '{"test":"hand_read_100","precision":0.97,"prefix_is_upazila":true}', 'migration 300', 'LGED road IDs cited in titles'),
  ('purchase',           2, '{"test":"hand_read_200","precision":0.97}', 'migration 300', 'purchases: no site; the office''s place from its address'),
  ('gazetteer_a',        3, '{"test":"typed_pin_backtest","within_m":150,"precision":0.97,"wilson_lo":0.95,"n_min":300,"disagreement_max":0.05}', 'migration 300', 'named institution, tier A'),
  ('gazetteer_b',        3, '{"test":"typed_pin_backtest","within_m":150,"precision":0.95,"wilson_lo":0.92,"n_min":300,"audit_200":0.95}', 'migration 300', 'named institution, tier B'),
  ('chainage_stretch',   4, '{"test":"stretch_vs_typed_pin","pin_within_stretch_plus_m":100,"precision":0.95}', 'migration 300', 'LGED chainage cut of a road line'),
  ('chainage_direction', 4, '{"test":"direction_vs_typed_pin","precision":0.95}', 'migration 300', 'which end of an LGED road is chainage 0 (rules a and b)'),
  ('bridge_on_map',      5, '{"test":"audit_200","precision":0.95}', 'migration 300', 'a bridge at a chainage, one mapped bridge in the window'),
  ('rhd_stretch',        6, '{"test":"landmark_calibration","median_err_m_max":1000,"audit_200":0.95}', 'migration 300', 'RHD N/R/Z roads from OpenStreetMap ref, cut by km chainage'),
  ('agent_site',         7, '{"test":"audit","precision":0.95,"wilson_lo":0.92,"reader_disagreement_max":0.15}', 'migration 300', 'two agent readers agree on a candidate'),
  ('agent_direction',    7, '{"test":"audit","precision":0.95,"reader_disagreement_max":0.15}', 'migration 300', 'two agent readers agree on a road''s zero end'),
  ('citizen_confirm',    8, '{"test":"moderated","approved_yes_min":2,"approved_no_max":0}', 'migration 300', 'visitors confirm a site (contribution kind confirm, migration 142)');
