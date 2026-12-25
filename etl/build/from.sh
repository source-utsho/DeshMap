#!/usr/bin/env bash
# `etl/refresh.sh from NN` rebuilds pub_next from step NN on and takes what the steps before NN
# made from the build that is live. This file holds what those steps leave for the later ones (the
# table below), the checks that refuse a `from` run whose reused tables are not the live build's,
# and the copying. build.sh and refresh.sh source it; run by hand it answers one question:
#
#   etl/build/from.sh check NN      exit 1, with every reason, unless `from NN` may run now
#   etl/build/from.sh starts        the steps `from` can start at
#
# How a reused table is known to be the live build's: build.sh notes, after each step, which run
# made it (bld.step_run: run id, the step file's md5) and, once per run, what it read from outside
# the build (bld.build_run.marks: src's last load, the migrations, gz, the gates, the app tables the
# steps read, the md5 of every rule in schema etl). Step 90 publishes the map step -> run into
# pub.build_info (build_id, steps), so after a swap bld and pub name the same runs. A failed
# build or check leaves bld naming the failed run and pub the old one: `from` then refuses.
set -euo pipefail

FROM_HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
FROM_ETL="$(cd "$FROM_HERE/.." && pwd -P)"

# What each step reads as the steps before it left it (`needs`), which of those it changes in
# place (`changes`), and what it reads from outside the build (`outside`: src, gz, app tables, the
# gates it reads by name; gate:* = it may read any gate). 00_places is etl/places/run.sh.
# Then, for each step `from` can start at, how each table the earlier steps leave comes back:
#   copy    copied from the live pub (no step from NN on changes it)
#   keep    a step from NN on changes it, so build.sh keeps a copy just before NN
#           (bld.keepNN_<schema>_<table>) and `from NN` restores it
#   reuse   used as the earlier steps left it in bld (no step from NN on changes it)
# etl/build/steps.test.ts reads every step's SQL and fails while this table says otherwise; after
# changing a step, `pnpm exec tsx etl/build/steps.ts` prints the table to paste here. A new start
# is a new `start NN copy` line (the test then fills in the rest).
STEP_TABLE="$(cat <<'TABLE'
steps 00_places 10_links 12_sources 20_record 30_place 32_place_sources 35_sharpen 36_locate 37_compound 37_lgcrrp 37_loc_agent 37_rhd 38_site_confirm 40_work_place 50_work 51_place_hint 52_work_road 60_firm_office 65_about_here 70_stats 80_indicator 90_search_index
00_places outside src
10_links needs pub_next.place_alias
10_links outside src
12_sources needs bld.member
12_sources changes bld.member
12_sources outside src
20_record needs bld.local_work bld.member bld.x_record
20_record outside src
30_place needs bld.local_work bld.member bld.x_record pub_next.place pub_next.place_alias pub_next.record pub_next.road
30_place outside gate:typed_coords src
32_place_sources needs bld.g_text bld.member bld.place_up bld.record_place bld.x_record pub_next.place pub_next.place_alias
32_place_sources changes bld.record_place
35_sharpen needs bld.place_up bld.record_place bld.x_own pub_next.place pub_next.place_alias pub_next.record
35_sharpen changes bld.record_place
35_sharpen outside src
36_locate needs bld.alias_cur bld.place_cur bld.place_up bld.record_place pub_next.place pub_next.place_alias pub_next.record pub_next.road pub_next.road_unit
36_locate changes bld.record_place pub_next.road pub_next.road_unit
36_locate outside gate:* gate:gazetteer_a gate:gazetteer_b gate:road_cited gate:road_code_derived gate:road_code_renumbered gz
37_compound needs bld.place_up bld.record_place pub_next.place pub_next.place_alias pub_next.record
37_compound changes bld.record_place
37_compound outside gate:compound gz
37_lgcrrp needs bld.place_centre bld.place_up bld.record_place pub_next.place pub_next.record
37_lgcrrp changes bld.record_place
37_lgcrrp outside gate:lgcrrp_scheme src
37_loc_agent needs bld.place_up bld.record_place pub_next.loc_candidate pub_next.place
37_loc_agent changes bld.record_place pub_next.loc_candidate
37_loc_agent outside app.loc_answer gate:agent_site gz
37_rhd needs bld.place_up bld.record_place pub_next.place pub_next.record
37_rhd changes bld.record_place
37_rhd outside gate:rhd_package gate:rhd_stretch gz src
38_site_confirm needs bld.record_place pub_next.record
38_site_confirm changes bld.record_place
38_site_confirm outside app.site_vote gate:citizen_confirm
40_work_place needs bld.place_up bld.record_place pub_next.place pub_next.place_alias pub_next.record
50_work needs bld.work_place pub_next.loc_candidate pub_next.place pub_next.place_alias pub_next.record
50_work changes pub_next.loc_candidate
50_work outside app.loc_answer gate:purchase src
51_place_hint needs pub_next.loc_candidate pub_next.record pub_next.work
51_place_hint outside gate:* gz
52_work_road needs pub_next.place pub_next.record pub_next.road pub_next.work pub_next.work_place
52_work_road changes pub_next.work pub_next.work_place
52_work_road outside gate:road_named gate:road_named_uncoded
60_firm_office needs bld.place_up pub_next.place pub_next.place_alias pub_next.record pub_next.work pub_next.work_place
60_firm_office changes pub_next.work pub_next.work_place
60_firm_office outside gate:purchase src
65_about_here needs bld.place_centre bld.place_up pub_next.loc_candidate pub_next.place pub_next.place_alias pub_next.record pub_next.record_place pub_next.work pub_next.work_place
65_about_here outside app.loc_answer gate:agent_site_about gz
70_stats needs bld.place_cur pub_next.place pub_next.work pub_next.work_place
80_indicator needs pub_next.record pub_next.work
90_search_index needs bld.build_day pub_next.firm pub_next.office pub_next.work pub_next.work_place
90_search_index changes pub_next.firm pub_next.office
90_search_index outside src
start 30 copy pub_next.place pub_next.place_alias pub_next.record
start 30 keep pub_next.road pub_next.road_unit
start 30 reuse bld.local_work bld.member bld.x_record
start 35 copy pub_next.place pub_next.place_alias pub_next.record
start 35 keep bld.record_place pub_next.road pub_next.road_unit
start 35 reuse bld.alias_cur bld.place_centre bld.place_cur bld.place_up bld.x_own
start 36 copy pub_next.place pub_next.place_alias pub_next.record
start 36 keep bld.record_place pub_next.road pub_next.road_unit
start 36 reuse bld.alias_cur bld.place_centre bld.place_cur bld.place_up
start 37 copy pub_next.loc_backtest pub_next.place pub_next.place_alias pub_next.record pub_next.road pub_next.road_unit
start 37 keep bld.record_place pub_next.loc_candidate
start 37 reuse bld.place_centre bld.place_cur bld.place_up
start 40 copy pub_next.loc_backtest pub_next.place pub_next.place_alias pub_next.record pub_next.road pub_next.road_unit
start 40 keep pub_next.loc_candidate
start 40 reuse bld.place_centre bld.place_cur bld.place_up bld.record_place
start 50 copy pub_next.loc_backtest pub_next.place pub_next.place_alias pub_next.record pub_next.record_place pub_next.road pub_next.road_unit
start 50 keep pub_next.loc_candidate
start 50 reuse bld.place_centre bld.place_cur bld.place_up bld.work_place
start 65 copy pub_next.loc_backtest pub_next.loc_candidate pub_next.place pub_next.place_alias pub_next.place_hint pub_next.record pub_next.record_place pub_next.road pub_next.road_unit pub_next.work pub_next.work_place pub_next.work_road
start 65 keep pub_next.firm pub_next.office
start 65 reuse bld.build_day bld.place_centre bld.place_cur bld.place_up
TABLE
)"

# (FROM_DB: etl/build/from.test.sh points these at a scratch database)
from_dm() {
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning -c enable_parallel_hash=off" deshmap-pg \
    psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d "${FROM_DB:-deshmap}" "$@"
}
from_log() { printf '%s %s\n' "$(TZ=Asia/Dhaka date '+%F %T')" "$*" >&2; }

# table_field HEAD FIELD -> the items of the line "HEAD FIELD …" (empty when there is none)
table_field() { awk -v h="$1" -v f="$2" '$1 == h && $2 == f { for (i = 3; i <= NF; i++) print $i }' <<<"$STEP_TABLE"; }
start_field() { awk -v n="$1" -v f="$2" '$1 == "start" && $2 == n && $3 == f { for (i = 4; i <= NF; i++) print $i }' <<<"$STEP_TABLE"; }
from_starts() { awk '$1 == "start" { print $2 }' <<<"$STEP_TABLE" | sort -u; }

# The steps build.sh runs, by the names bld.step_run uses: 00_places, then etl/build/NN_*.sql.
step_names() {
  echo 00_places
  local f
  for f in "$FROM_HERE"/[0-9][0-9]_*.sql; do
    f="$(basename "$f" .sql)"
    [[ "$f" == 00_* ]] || echo "$f"
  done
}

# step_md5 STEP -> md5 of the code that step runs (the place spine: every file of etl/places)
step_md5() {
  if [[ "$1" == 00_places ]]; then
    find "$FROM_ETL/places" -type f -print0 | sort -z | xargs -0 cat | md5sum | cut -d' ' -f1
  else
    md5sum < "$FROM_HERE/$1.sql" | cut -d' ' -f1
  fi
}

# The rules (schema etl) by name -> md5 of every definition of that name (functions, views).
RULES_SQL="
  select p.proname::text as name,
         string_agg(pg_get_functiondef(p.oid), E'\n' order by pg_get_function_identity_arguments(p.oid)) as def
    from pg_proc p where p.pronamespace = 'etl'::regnamespace and p.prokind = 'f' group by 1
  union all
  select c.relname::text, pg_get_viewdef(c.oid) from pg_class c where c.relnamespace = 'etl'::regnamespace and c.relkind = 'v'"

# from_marks -> JSON of what the build reads from outside itself, as it is now
from_marks() {
  local app_sql="" t
  for t in $(awk '$2 == "outside" { for (i = 3; i <= NF; i++) print $i }' <<<"$STEP_TABLE" | grep '^app\.' | sort -u); do
    app_sql+=", '$t', (select md5(coalesce(string_agg(x::text, E'\n' order by x::text), '')) from $t x)"
  done
  from_dm -At <<SQL
select jsonb_build_object(
  'src', (select coalesce(max(finished_at)::text, '') from src.load_log),
  'migrations', (select md5(coalesce(string_agg(name, ',' order by name), '')) from app.schema_migration),
  -- gz changes only whole: etl/gz/swap.sql renames a new schema in, so every table has a new oid
  -- (nothing writes a gz table in place). Named through pg_class, so a missing gz is a mark too.
  'gz', (select md5(coalesce(string_agg(c.relname || ':' || c.oid, ',' order by c.relname), ''))
           from pg_class c where c.relnamespace = to_regnamespace('gz') and c.relkind in ('r', 'v', 'm')),
  -- a gate's bar as well as its switch: step 37_lgcrrp reads threshold -> 'tiers'
  'gates', (select coalesce(jsonb_object_agg(method, jsonb_build_object('enabled', enabled, 'threshold', threshold)), '{}')
              from app.loc_gate),
  'rules', (select jsonb_object_agg(name, md5(def)) from ($RULES_SQL) r)
  $app_sql)
SQL
}

# from_record_bookkeeping: the two tables, made again when step 10 has dropped schema bld
BOOKKEEPING_SQL="
create schema if not exists bld;
create table if not exists bld.build_run (run_id text primary key, mode text not null,
  started_at timestamptz not null default now(), marks jsonb not null);
create table if not exists bld.step_run (step text primary key, run_id text not null, mode text not null,
  file_md5 text not null, finished_at timestamptz not null default now(), steps jsonb, keep_rows jsonb);"

# from_record RUN MODE MARKS STEP… : note that RUN (MODE full, from or dev) made each STEP now
from_record() {
  local run="$1" mode="$2" marks="$3" s values=""; shift 3
  for s in "$@"; do values+="${values:+,}('$s', '$(step_md5 "$s")')"; done
  from_dm -v run="$run" -v mode="$mode" -v marks="$marks" <<SQL
$BOOKKEEPING_SQL
insert into bld.build_run (run_id, mode, marks) values (:'run', :'mode', :'marks'::jsonb)
on conflict (run_id) do update set marks = excluded.marks;
insert into bld.step_run (step, run_id, mode, file_md5)
select s, :'run', :'mode', m from (values $values) v(s, m)
on conflict (step) do update set run_id = excluded.run_id, mode = excluded.mode, file_md5 = excluded.file_md5,
  finished_at = now(), steps = null, keep_rows = null;
delete from bld.build_run b where b.run_id <> :'run' and not exists (select 1 from bld.step_run s where s.run_id = b.run_id);
SQL
}

# from_invalidate RUN NN [only]: before a run changes anything, its steps (NN on; with `only`, NN
# alone) are noted as RUN's and `running`, so a run that dies half-way leaves notes `from` refuses
# (the tables they name are no longer what their last whole run made). A run that ends notes them
# again (from_record).
from_invalidate() {
  local op='>='; [[ "${3:-}" == only ]] && op='='
  from_dm -v run="$1" <<SQL
select to_regclass('bld.step_run') is not null as have \\gset
\\if :have
update bld.step_run set run_id = :'run', mode = 'running', finished_at = now(), steps = null, keep_rows = null
 where step ~ '^\d\d_' and step <> '00_places' and left(step, 2) $op '$2';
\\endif
SQL
}

# from_publish RUN MODE: (build.sh, after step 90) which run made each step, into pub_next.build_info
# (`from` compares it with bld once pub_next is pub); MODE unverified also stops swap.sh
from_publish() {
  from_dm -v run="$1" -v mode="$2" <<'SQL'
update pub_next.build_info set build_id = :'run', build_mode = :'mode',
       steps = (select jsonb_object_agg(step, run_id) from bld.step_run where step ~ '^\d\d_');
SQL
}

# keep_name NN schema.table -> bld.keepNN_schema_table
keep_name() { echo "bld.keep$1_${2/./_}"; }

# from_keep NN: (build.sh, just before step NN, having run the step before it) copy the tables a
# later step changes, so that `from NN` can put them back as they were here
from_keep() {
  local n="$1" t k sql="" rows=""
  [[ -n "${DESHMAP_LOCK_HELD:-}" ]] || { from_log "from.sh: keep runs only under the refresh lock (build.sh)"; return 1; }
  for t in $(start_field "$n" keep); do
    k="$(keep_name "$n" "$t")"
    sql+="drop table if exists $k; create table $k (like $t including all); insert into $k select * from $t;"
    rows+="${rows:+, }'$t', (select count(*) from $k)"
  done
  [[ -n "$sql" ]] || return 0
  from_dm <<SQL
$BOOKKEEPING_SQL
$sql
-- the runs of the steps before NN at this moment: a keep is good only while they are unchanged
insert into bld.step_run (step, run_id, mode, file_md5, steps, keep_rows)
select 'keep$n', '${DESHMAP_RUN_ID:-}', 'keep', '',
       (select coalesce(jsonb_object_agg(step, run_id), '{}') from bld.step_run where step ~ '^\d\d_' and left(step, 2) < '$n'),
       jsonb_build_object($rows)
on conflict (step) do update set run_id = excluded.run_id, finished_at = now(), steps = excluded.steps, keep_rows = excluded.keep_rows;
SQL
}

# from_check NN: every reason `from NN` must not run now, one per line (none: it may run), each
# with the start that would take it
from_check() {
  local out rc=0
  out="$(from_reasons "$1")" || rc=$?
  [[ -z "$out" ]] || from_hint <<<"$out"
  return "$rc"
}

# from_hint: on stdin from_reasons' lines; adds to each the latest start that would not refuse for
# that reason (one that runs the step named again, or keeps a new copy)
from_hint() {
  local line s t best
  while IFS= read -r line; do
    s=""
    if [[ "$line" =~ ^step\ ([0-9][0-9])_ ]]; then s="${BASH_REMATCH[1]}"
    elif [[ "$line" =~ ^the\ kept\ copy\ bld\.keep([0-9][0-9])_ || "$line" =~ kept\ for\ from\ ([0-9][0-9]) ]]; then
      # a start before NN keeps that copy anew
      s="$(printf '%02d' "$(( 10#${BASH_REMATCH[1]} - 1 ))")"
    elif [[ "$line" =~ could\ not\ note ]]; then s=00
    fi
    if [[ -z "$s" ]]; then printf '%s\n' "$line"; continue; fi
    best=""
    for t in $(from_starts); do [[ "$t" > "$s" ]] || best="$t"; done
    if [[ -n "$best" ]]; then printf '%s (latest start that takes this: from %s)\n' "$line" "$best"
    else printf '%s (only a full refresh takes this)\n' "$line"; fi
  done
}

# from_reasons NN: the reasons themselves
from_reasons() {
  local n="$1" s ok=1 have
  if ! from_starts | grep -qx "$n"; then
    echo "from $n is not a step 'from' can start at (it can: $(from_starts | tr '\n' ' '))"; return
  fi
  # The plan below holds only for the steps the table was made with: a step file added, renamed or
  # removed since (the table not pasted again) refuses every start.
  local known; known="$(awk '$1 == "steps" { for (i = 2; i <= NF; i++) print $i }' <<<"$STEP_TABLE")"
  local unknown; unknown="$(comm -3 <(step_names | sort) <(sort -u <<<"$known") | tr -d '\t' | paste -sd' ')"
  if [[ -n "$unknown" ]]; then
    echo "the step files and from.sh's step table differ ($unknown): paste the table 'pnpm exec tsx etl/build/steps.ts' prints"; return
  fi
  # Every query here fails closed: an answer it could not get is a reason to refuse.
  local fail="the safety check could not read the database (see above): refusing"
  have="$(from_dm -At -c "select to_regclass('bld.step_run') is not null and to_regclass('bld.build_run') is not null
                              and exists (select 1 from information_schema.columns
                                           where table_schema = 'pub' and table_name = 'build_info' and column_name = 'steps')")" \
    || { echo "$fail"; return; }
  # (asked apart: the column must exist before a query may name it)
  if [[ "$have" == t ]]; then
    have="$(from_dm -At -c "select coalesce((select steps is not null from pub.build_info limit 1), false)")" || { echo "$fail"; return; }
  fi
  if [[ "$have" != t ]]; then
    echo "no build has recorded which run made each step yet (bld.step_run, pub.build_info.steps): the first 'etl/refresh.sh full' with this code records them"
    return
  fi
  local before=() needs_sql="" seeds_sql="" md5_sql="" item
  while read -r s; do
    [[ "${s:0:2}" < "$n" ]] || continue
    before+=("$s")
    md5_sql+="${md5_sql:+,}('$s', '$(step_md5 "$s")')"
    needs_sql+="${needs_sql:+,}('$s', 'migrations')"
    for item in $(table_field "$s" outside); do needs_sql+=",('$s', '$item')"; done
    if [[ "$s" != 00_places ]]; then
      for item in $(grep -ohE '\betl\.[a-z_0-9]+' "$FROM_HERE/$s.sql" | sort -u | sed 's/^etl\.//'); do
        seeds_sql+="${seeds_sql:+,}('$s', '$item')"
      done
    fi
  done < <(step_names)
  local keeps; keeps="$(start_field "$n" keep | paste -sd' ')"
  local marks; marks="$(from_marks)" || { echo "what the build reads from outside could not be read now (from_marks failed): refusing"; return; }

  from_dm -At -v marks="$marks" -v start="$n" <<SQL
with steps(step, md5) as (values $md5_sql),
need(step, item) as (values $needs_sql),
live as (select steps from pub.build_info),
mine as (select coalesce(jsonb_object_agg(step, run_id), '{}') as m from bld.step_run where step in (select step from steps))
-- the steps before NN: made, by a whole run (not --only / --from by hand), the one pub was built by,
-- from the code there is now
select format('step %s: no run of it is recorded in bld', s.step)
  from steps s left join bld.step_run r using (step) where r.step is null
union all
select format('step %s was last run by %s (%s), not by a whole build', r.step, r.run_id, r.mode)
  from steps s join bld.step_run r using (step) where r.mode not in ('full', 'from')
union all
select format('step %s: bld holds run %s, but the live pub was built with run %s (a later build or check failed, or a step was run again)',
              r.step, r.run_id, coalesce(live.steps ->> r.step, 'none'))
  from steps s join bld.step_run r using (step), live where live.steps ->> r.step is distinct from r.run_id
union all
select format('step %s: its code changed since run %s made it (etl/build/%s.sql or etl/places)', r.step, r.run_id, r.step)
  from steps s join bld.step_run r using (step) where r.file_md5 <> s.md5
union all
-- the inputs from outside the build that those steps read
select format('step %s read %s, which changed since run %s', n.step, n.item, r.run_id)
  from need n join bld.step_run r using (step) join bld.build_run b using (run_id)
 where case when n.item = 'gate:*' then b.marks -> 'gates' is distinct from (:'marks'::jsonb) -> 'gates'
            when n.item like 'gate:%' then b.marks -> 'gates' -> substr(n.item, 6) is distinct from (:'marks'::jsonb) -> 'gates' -> substr(n.item, 6)
            else b.marks -> n.item is distinct from (:'marks'::jsonb) -> n.item end
union all
-- the copies kept just before NN, taken while those steps were the ones there are now
select 'nothing was kept for from ' || :'start' || ' (bld.step_run keep' || :'start' || ')'
 where '$keeps' <> '' and not exists (select 1 from bld.step_run where step = 'keep' || :'start')
union all
select 'the copies kept for from ' || :'start' || ' were taken after other runs of the steps before it'
  from bld.step_run k, mine where k.step = 'keep' || :'start' and k.steps is distinct from mine.m
union all
-- (a full build that could not read them noted that instead, and goes on: see build.sh)
select distinct format('run %s could not note what it read from outside the build (%s)', b.run_id, b.marks ->> 'no_marks')
  from steps s join bld.step_run r using (step) join bld.build_run b using (run_id) where b.marks ? 'no_marks';
SQL
  (( $? == 0 )) || echo "$fail"
  # the kept copies are whole (as many rows as when they were kept)
  local t k want got
  for t in $(start_field "$n" keep); do
    k="$(keep_name "$n" "$t")"
    want="$(from_dm -At -c "select keep_rows ->> '$t' from bld.step_run where step = 'keep$n'")" || { echo "$fail"; return; }
    got="$(from_dm -At -c "select case when to_regclass('$k') is null then 'none' end")" || { echo "$fail"; return; }
    if [[ -z "$got" ]]; then got="$(from_dm -At -c "select count(*) from $k")" || { echo "$fail"; return; }; fi
    [[ -n "$want" && "$got" == "$want" ]] || echo "the kept copy $k has ${got} rows, not ${want:-a recorded number}"
  done
  # The rules those steps call, directly or through other rules, as they read now: installed in a
  # transaction that is rolled back, so the live rules are unchanged whatever the answer (not
  # read-only, though: see the lock below).
  if [[ -n "$seeds_sql" ]]; then
    local prelude_names
    prelude_names="$(cd "$FROM_HERE" && grep -ohE 'create or replace (function|view) etl\.[a-z_0-9]+' 00_rules.sql loc_agent_rules.sql hooks/site_place_key.sql hooks/site_confirm.sql views.sql \
                     | sed 's/.*etl\.//' | sort -u | paste -sd,)"
    local out rc
    set +e
    out="$({
      # (only the definitions' text is compared, so bodies need not be checked against the tables)
      # (replacing a view locks it against every reader until the rollback: give up after 3 s)
      echo "begin; set local check_function_bodies = off; set local lock_timeout = '3s';"
      cat "$FROM_HERE/00_rules.sql" "$FROM_HERE/loc_agent_rules.sql" "$FROM_HERE/hooks/site_place_key.sql" "$FROM_HERE/hooks/site_confirm.sql" "$FROM_HERE/views.sql"
      cat <<SQL
with recursive defs as ($RULES_SQL),
seed(step, name) as (values $seeds_sql),
clo(step, name) as (
  select step, name from seed
  union
  select c.step, m[1] from clo c join defs d on d.name = c.name cross join lateral regexp_matches(d.def, '\metl\.([a-z_0-9]+)', 'g') m
)
select 'refuse: ' || format('step %s calls the rule etl.%s, which changed since run %s made it', c.step, c.name, r.run_id)
  from clo c join defs d using (name) join bld.step_run r on r.step = c.step join bld.build_run b using (run_id)
 where c.name = any (string_to_array('$prelude_names', ','))
   and b.marks -> 'rules' ->> c.name is distinct from md5(d.def)
 order by 1;
rollback;
SQL
    } | from_dm -At -f - 2>&1)"
    rc=$?
    set -e
    if (( rc != 0 )); then
      echo "the rules in etl/build do not install: $(tail -n 3 <<<"$out" | paste -sd' ')"
    else
      sed -n 's/^refuse: //p' <<<"$out"
    fi
  fi
}

# copy_from_pub TABLE[@SOURCE]…: pub_next.T shaped as pub.T, with its keys, indexes (by their own
# names, so a later step's `create index if not exists` finds them) and comment, its rows from pub.T
# or from SOURCE (a copy build.sh kept); then the foreign keys between the tables named
copy_from_pub() {
  local a t src sql="" names=""
  for a in "$@"; do
    t="${a%%@*}"; t="${t#pub_next.}"
    src="pub.$t"; [[ "$a" == *@* ]] && src="${a#*@}"
    names+="$t,"
    sql+="
select to_regclass('pub.$t') is not null and to_regclass('$src') is not null as have \\gset
\\if :have
create table pub_next.$t (like pub.$t including all excluding indexes);
insert into pub_next.$t select * from $src;
select format('alter table pub_next.%I add constraint %I %s', '$t', conname, pg_get_constraintdef(oid))
  from pg_constraint where conrelid = 'pub.$t'::regclass and contype in ('p', 'u', 'x') order by conname \\gexec
select replace(pg_get_indexdef(i.indexrelid), ' ON pub.', ' ON pub_next.')
  from pg_index i where i.indrelid = 'pub.$t'::regclass
   and not exists (select 1 from pg_constraint c where c.conindid = i.indexrelid and c.conrelid = i.indrelid) \\gexec
select format('comment on table pub_next.%I is %L', '$t', obj_description('pub.$t'::regclass, 'pg_class'))
 where obj_description('pub.$t'::regclass, 'pg_class') is not null \\gexec
analyze pub_next.$t;
\\echo copied $src
\\else
$(if [[ "$t" == loc_backtest ]]; then
    echo "\\echo pub.$t does not exist: not copied (only a LOC_EVAL build makes it)"
  else
    echo "do \$\$ begin raise exception 'pub.$t or $src does not exist: from cannot take it from the live build'; end \$\$;"
  fi)
\\endif"
  done
  sql+="
select format('alter table pub_next.%I add constraint %I %s', (select relname from pg_class where oid = c.conrelid), c.conname,
              replace(pg_get_constraintdef(c.oid), 'REFERENCES pub.', 'REFERENCES pub_next.'))
  from pg_constraint c
 where c.contype = 'f' and c.connamespace = 'pub'::regnamespace
   and to_regclass('pub_next.' || (select relname from pg_class where oid = c.conrelid)) is not null
   and (select relname from pg_class where oid = c.conrelid) = any (string_to_array('$names', ','))
 order by 1 \\gexec"
  from_dm -f - <<<"$sql"
}

# from_prepare NN RUN [unverified]: a fresh pub_next holding what the steps before NN made, as the
# live build made it; an unverified one is marked so that swap.sh refuses it
from_prepare() {
  local n="$1" run="$2" t k
  [[ -n "${DESHMAP_LOCK_HELD:-}" ]] || { from_log "from.sh: prepare runs only under the refresh lock (etl/refresh.sh from)"; return 1; }
  [[ -n "$run" ]] || { from_log "from.sh: from_prepare NN RUN"; return 1; }
  # (every command checked: a caller's `if` or `||` turns errexit off in here)
  # (first: the restore below changes tables steps NN on change, and this run may die half-way)
  from_invalidate "$run" "$n" || return 1
  from_dm -c "drop schema if exists pub_next cascade" -c "create schema pub_next" || return 1
  if [[ "${3:-}" == unverified ]]; then
    from_dm -c "comment on schema pub_next is 'unverified: built by $run past the refusals of etl/refresh.sh from; swap.sh refuses it'" || return 1
  fi
  # (a kept pub_next table comes back shaped as the live pub's, with its rows from the kept copy:
  # `like` alone would lose its foreign keys and its indexes' names)
  local list=() keeps_bld=()
  for t in $(start_field "$n" copy); do list+=("$t"); done
  for t in $(start_field "$n" keep); do
    if [[ "$t" == pub_next.* ]]; then list+=("$t@$(keep_name "$n" "$t")"); else keeps_bld+=("$t"); fi
  done
  copy_from_pub "${list[@]}" || { from_log "from $n: copying from pub failed"; return 1; }
  for t in "${keeps_bld[@]}"; do
    k="$(keep_name "$n" "$t")"
    from_log "from $n: $t restored from $k"
    from_dm -c "drop table if exists $t" -c "create table $t (like $k including all)" \
            -c "insert into $t select * from $k" -c "analyze $t" || return 1
  done
  from_log "from $n: pub_next ready (copied: $(start_field "$n" copy | paste -sd' '); kept: $(start_field "$n" keep | paste -sd' '); reused in bld: $(start_field "$n" reuse | paste -sd' '))"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  case "${1:-}" in
    check)
      [[ -n "${2:-}" ]] || { echo "usage: $0 check NN" >&2; exit 2; }
      reasons="$(from_check "$2")" || reasons+="${reasons:+$'\n'}the safety check failed: refusing"
      if [[ -n "$reasons" ]]; then printf '%s\n' "$reasons"; exit 1; fi
      echo "from $2 may run: the steps before it are the live build's"
      ;;
    starts) from_starts ;;
    *) sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
  esac
fi
