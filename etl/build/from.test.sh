#!/bin/bash
# Tests the refusals of `etl/refresh.sh from NN` (etl/build/from.sh) on a scratch database that
# is made and dropped here (deshmap_fromtest, in the deshmap-pg container; nothing else is touched):
#   bash etl/build/from.test.sh
# A pretend full build records its steps the way build.sh does; then each case changes one thing
# and the check must refuse (or, for an input only later steps read, must not).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
export FROM_DB=deshmap_fromtest DESHMAP_LOCK_HELD=1
S=$(mktemp -d)
pg() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -U deshmap "$@"; }
trap 'pg -d deshmap -c "drop database if exists $FROM_DB" >/dev/null 2>&1 || true; rm -rf "$S"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }

pg -d deshmap -c "drop database if exists $FROM_DB" -c "create database $FROM_DB template template0" \
   -c "alter database $FROM_DB set check_function_bodies = off" >/dev/null
db() { pg -d "$FROM_DB" "$@"; }
db >/dev/null <<'SQL'
create extension postgis; create extension pg_trgm; create extension fuzzystrmatch; create extension unaccent;
create schema app; create schema src; create schema gz; create schema pub; create schema bld;
create table app.schema_migration (name text primary key);
insert into app.schema_migration values ('300_location_gates.sql');
create table app.loc_gate (method text primary key, enabled bool not null);
insert into app.loc_gate values ('typed_coords', true), ('gazetteer_b', false), ('compound', true);
create table app.loc_answer (id int); create table app.site_vote (id int);
create table src.load_log (finished_at timestamptz, mode text);
insert into src.load_log values ('2026-12-24 19:42+00', 'full');
create table gz.source (source_id text primary key); insert into gz.source values ('osm');
create table pub.place (place_id text primary key, name text); create index place_name on pub.place (name);
create table pub.place_alias (alias_norm text, place_id text references pub.place, primary key (alias_norm, place_id));
create table pub.road (road_code text primary key, upazila_id text references pub.place);
create table pub.record (record_id text primary key, work_id bigint); create index record_work on pub.record (work_id);
comment on table pub.record is 'one row per source record';
insert into pub.place values ('D-1', 'Dhaka'); insert into pub.place_alias values ('dhaka', 'D-1');
insert into pub.road values ('413', 'D-1'); insert into pub.record values ('T-1', 1), ('T-2', 1);
create table pub.build_info (built_at timestamptz, build_id text, steps jsonb);
create table bld.record_place (record_id text, method text); create index on bld.record_place (record_id);
insert into bld.record_place values ('T-1', null), ('T-2', 'gazetteer_a');
SQL
# the src tables (their definitions only, from DeshMap's database): the build's views read them
docker exec deshmap-pg pg_dump -U deshmap -d deshmap --schema-only --no-owner -n src -T src.load_log \
  | sed '/^CREATE SCHEMA src;/d' | db >/dev/null
# the rules, as build.sh installs them
for f in 00_rules.sql loc_agent_rules.sql hooks/site_place_key.sql hooks/site_confirm.sql views.sql; do db -f - < "$HERE/$f" >/dev/null; done

# shellcheck source=from.sh
. "$HERE/from.sh"
RUN=full-test
MARKS="$(from_marks)"
steps=($(step_names))
before36=(); for s in "${steps[@]}"; do [[ "${s:0:2}" < 36 ]] && before36+=("$s"); done
from_record "$RUN" full "$MARKS" "${before36[@]}"
DESHMAP_RUN_ID="$RUN" from_keep 36
from_record "$RUN" full "$MARKS" "${steps[@]}"
publish() { db -c "delete from pub.build_info" \
               -c "insert into pub.build_info select now(), '$RUN', jsonb_object_agg(step, run_id) from bld.step_run where step ~ '^\d\d_'"; }
publish

pass() { local r; r="$(from_check "$1")"; [[ -z "$r" ]] || fail "from $1 refused: $r"; }
refuses() {  # refuses NN PATTERN WHY
  local r; r="$(from_check "$1")"
  grep -qE "$2" <<<"$r" || fail "$3: from $1 should refuse with /$2/, said: ${r:-nothing}"
}

pass 36
refuses 38 'not a step' 'a start with no plan'

# the build that made bld is not the live one
db -c "update pub.build_info set steps = jsonb_set(steps, '{30_place}', '\"full-older\"')" >/dev/null
refuses 36 'step 30_place: bld holds run full-test, but the live pub was built with run full-older' 'bld and pub differ'
publish
# a step run again by hand
db -c "update bld.step_run set mode = 'dev' where step = '20_record'" >/dev/null
refuses 36 'step 20_record was last run by full-test \(dev\)' 'a step run by hand'
db -c "update bld.step_run set mode = 'full' where step = '20_record'" >/dev/null
# the code of an earlier step changed
db -c "update bld.step_run set file_md5 = 'x' where step = '35_sharpen'" >/dev/null
refuses 36 'step 35_sharpen: its code changed' 'a changed step file'
from_record "$RUN" full "$MARKS" "${steps[@]}"
pass 36

# inputs from outside the build
db -c "insert into src.load_log values (now(), 'tenders')" >/dev/null
refuses 36 'read src, which changed' 'an hourly top-up changed src'
db -c "delete from src.load_log where mode = 'tenders'" >/dev/null
db -c "insert into app.schema_migration values ('999_new.sql')" >/dev/null
refuses 36 'read migrations, which changed' 'a new migration'
db -c "delete from app.schema_migration where name = '999_new.sql'" >/dev/null
db -c "update app.loc_gate set enabled = false where method = 'typed_coords'" >/dev/null
refuses 36 'step 30_place read gate:typed_coords' 'a gate an earlier step reads'
db -c "update app.loc_gate set enabled = true where method = 'typed_coords'" >/dev/null
db -c "update app.loc_gate set enabled = true where method = 'gazetteer_b'" >/dev/null
pass 36   # step 36 reads that gate itself: from 36 is how it takes effect
db -c "update app.loc_gate set enabled = false where method = 'gazetteer_b'" >/dev/null
db -c "insert into gz.source values ('nsdi')" >/dev/null
pass 36   # the gazetteer is read from step 36 on
db -c "delete from gz.source where source_id = 'nsdi'" >/dev/null

# the kept copies
db -c "delete from bld.keep36_bld_record_place where record_id = 'T-2'" >/dev/null
refuses 36 'the kept copy bld.keep36_bld_record_place has 1 rows, not 2' 'a kept copy cut short'
DESHMAP_RUN_ID="$RUN" from_keep 36
from_record full-other full "$MARKS" 32_place_sources
db -c "update pub.build_info set steps = jsonb_set(steps, '{32_place_sources}', '\"full-other\"')" >/dev/null
refuses 36 'kept for from 36 were taken after other runs' 'a kept copy older than a step before it'
from_record "$RUN" full "$MARKS" "${steps[@]}"; publish
db -c "delete from bld.step_run where step = 'keep36'" >/dev/null
refuses 36 'nothing was kept for from 36' 'no kept copy'
DESHMAP_RUN_ID="$RUN" from_keep 36
pass 36

# the rules: one an earlier step calls, through another rule or directly; one only step 36 calls
db -c "update bld.build_run set marks = jsonb_set(marks, '{rules,bn_fold}', '\"x\"')" >/dev/null
refuses 36 'step 10_links calls the rule etl.bn_fold, which changed' 'a rule an earlier step calls'
from_record "$RUN" full "$MARKS" "${steps[@]}"
db -c "update bld.build_run set marks = jsonb_set(marks, '{rules,m3_tier}', '\"x\"')" >/dev/null
pass 36
from_record "$RUN" full "$MARKS" "${steps[@]}"

# no build has recorded its steps
db -c "update pub.build_info set steps = null" >/dev/null
refuses 36 'no build has recorded which run made each step yet' 'a pub from before this code'
publish
pass 36

# the restore: a fresh pub_next with the copied tables (keys, indexes, comment, foreign keys) and the kept one
from_prepare 36
got="$(db -At -c "select (select count(*) from pub_next.record) || ' ' || (select count(*) from bld.record_place) || ' '
                    || (select string_agg(indexname, ',' order by indexname) from pg_indexes where schemaname = 'pub_next' and tablename = 'record') || ' '
                    || coalesce(obj_description('pub_next.record'::regclass, 'pg_class'), '-') || ' '
                    || (select count(*) from pg_constraint where connamespace = 'pub_next'::regnamespace and contype = 'f')")"
[[ "$got" == "2 2 record_pkey,record_work one row per source record 2" ]] || fail "prepare made: $got"

# refresh.sh and build.sh refuse the unsafe forms before they do anything
printf 'DESHMAP_EXPORT_DIR=%s\n' "$S/export" > "$S/env"
out="$(DESHMAP_ENV="$S/env" bash "$HERE/../refresh.sh" from 36 --unverified 2>&1 || true)"
grep -q 'only goes with --build-only' <<<"$out" || fail "--unverified without --build-only: $out"
out="$(DESHMAP_ENV="$S/env" bash "$HERE/../refresh.sh" from 3x 2>&1 || true)"
grep -q 'usage: etl/refresh.sh from NN' <<<"$out" || fail "from 3x: $out"
out="$(DESHMAP_RUN_ID=x bash "$HERE/build.sh" --resume 36 2>&1 || true)"
grep -q -- '--resume is for' <<<"$out" || fail "build.sh --resume by hand: $out"

echo "from.test.sh: passed"
