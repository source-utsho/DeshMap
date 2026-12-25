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
create table app.loc_gate (method text primary key, enabled bool not null, threshold jsonb not null default '{}');
insert into app.loc_gate values ('typed_coords', true, '{}'), ('gazetteer_b', false, '{}'), ('compound', true, '{}'),
  ('lgcrrp_scheme', true, '{"tiers": ["A"]}');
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
create table pub.road_unit (unit_id text primary key, road_code text); insert into pub.road_unit values ('u1', '413');
create table pub.build_info (built_at timestamptz, build_id text, build_mode text, steps jsonb);
-- what the build has in pub_next when build.sh keeps for from 36 (as the swap later made it pub)
create schema pub_next;
create table pub_next.road (like pub.road including all); insert into pub_next.road select * from pub.road;
create table pub_next.road_unit (like pub.road_unit including all); insert into pub_next.road_unit select * from pub.road_unit;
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
# the step-90 table and build.sh's publish (from_publish), then the swap's effect: pub_next is pub
publish() {
  db -c "drop table if exists pub_next.build_info" \
     -c "create table pub_next.build_info (built_at timestamptz, build_id text, build_mode text, steps jsonb)" \
     -c "insert into pub_next.build_info (built_at) values (now())" >/dev/null
  from_publish "$RUN" full
  db -c "delete from pub.build_info" -c "insert into pub.build_info select * from pub_next.build_info" >/dev/null
}
publish
[[ "$(db -At -c "select build_id || ' ' || build_mode || ' ' || (steps ->> '36_locate') || ' ' || (steps ? '00_places') from pub.build_info")" \
   == "full-test full full-test true" ]] || fail "from_publish wrote: $(db -At -c "select * from pub.build_info")"

pass() { local r; r="$(from_check "$1")" || fail "from_check $1 failed"; [[ -z "$r" ]] || fail "from $1 refused: $r"; }
refuses() {  # refuses NN PATTERN WHY
  local r; r="$(from_check "$1")" || true
  grep -qE "$2" <<<"$r" || fail "$3: from $1 should refuse with /$2/, said: ${r:-nothing}"
}

pass 36
refuses 38 'not a step' 'a start with no plan'
# a step file the table was not made with (a new step: 37_new.sql), or a step gone: every start refuses
TABLE_AS_MADE="$STEP_TABLE"
STEP_TABLE="$(sed '/^steps /s/ 37_rhd//' <<<"$TABLE_AS_MADE")"
refuses 50 'step files and from.sh.s step table differ \(37_rhd\)' 'a step file the table does not know'
STEP_TABLE="$(sed '/^steps /s/$/ 37_gone/' <<<"$TABLE_AS_MADE")"
refuses 36 'differ \(37_gone\)' 'a step the table knows and no file has'
STEP_TABLE="$TABLE_AS_MADE"

# the build that made bld is not the live one
db -c "update pub.build_info set steps = jsonb_set(steps, '{30_place}', '\"full-older\"')" >/dev/null
refuses 36 'step 30_place: bld holds run full-test, but the live pub was built with run full-older' 'bld and pub differ'
publish
# a step run again by hand
db -c "update bld.step_run set mode = 'dev' where step = '20_record'" >/dev/null
refuses 36 'step 20_record was last run by full-test \(dev\).*\(only a full refresh takes this\)$' 'a step run by hand'
db -c "update bld.step_run set mode = 'full' where step = '20_record'" >/dev/null
# the code of an earlier step changed
db -c "update bld.step_run set file_md5 = 'x' where step = '35_sharpen'" >/dev/null
refuses 36 'step 35_sharpen: its code changed' 'a changed step file'
from_record "$RUN" full "$MARKS" "${steps[@]}"
pass 36

# runs that die half-way: their steps are noted as running before they change anything
renote() { from_record "$RUN" full "$MARKS" "${steps[@]}"; DESHMAP_RUN_ID="$RUN" from_keep 36; }
from_prepare 36 from36-dead >/dev/null 2>&1   # `from 36` prepared, then died inside step 36
refuses 40 'step 36_locate was last run by from36-dead \(running\)' 'from 40 after a from 36 that died'
pass 36                                         # from 36 again restores the kept copy: right
renote
from_invalidate dev-dead 36 only                 # `build.sh --only 36` died
refuses 40 'step 36_locate was last run by dev-dead \(running\)' 'from 40 after a dead --only 36'
[[ "$(db -At -c "select string_agg(step, ',' order by step) from bld.step_run where mode = 'running'")" == 36_locate ]] \
  || fail "--only 36 noted more than step 36 as running"
renote
from_invalidate dev-dead 30 only                 # `build.sh --only 30` died
refuses 35 'step 30_place was last run by dev-dead \(running\)' 'from 35 after a dead --only 30'
renote
from_invalidate from40-dead 40                   # `from 40` died
refuses 50 'step 40_work_place was last run by from40-dead \(running\)' 'from 50 after a dead from 40'
renote
pass 36

# inputs from outside the build
db -c "insert into src.load_log values (now(), 'tenders')" >/dev/null
refuses 36 'read src, which changed' 'an hourly top-up changed src'
db -c "delete from src.load_log where mode = 'tenders'" >/dev/null
db -c "insert into app.schema_migration values ('999_new.sql')" >/dev/null
refuses 36 'read migrations, which changed' 'a new migration'
db -c "delete from app.schema_migration where name = '999_new.sql'" >/dev/null
db -c "update app.loc_gate set enabled = false where method = 'typed_coords'" >/dev/null
refuses 36 'step 30_place read gate:typed_coords, .*\(latest start that takes this: from 30\)$' 'a gate an earlier step reads'
db -c "update app.loc_gate set enabled = true where method = 'typed_coords'" >/dev/null
db -c "update app.loc_gate set enabled = true where method = 'gazetteer_b'" >/dev/null
pass 36   # step 36 reads that gate itself: from 36 is how it takes effect
refuses 37 'step 36_locate read gate' 'from 37 after a gate step 36 reads'
db -c "update app.loc_gate set enabled = false where method = 'gazetteer_b'" >/dev/null
# a gate's bar changed by hand, the gate left open (step 37_lgcrrp reads threshold -> 'tiers')
db -c "update app.loc_gate set threshold = '{\"tiers\": [\"A\", \"B\"]}' where method = 'lgcrrp_scheme'" >/dev/null
for n in 40 50 65; do
  refuses "$n" 'step 37_lgcrrp read gate:lgcrrp_scheme, which changed' "from $n after a gate's threshold changed"
done
pass 36
db -c "update app.loc_gate set threshold = '{\"tiers\": [\"A\"]}' where method = 'lgcrrp_scheme'" >/dev/null
! from_check 40 | grep -q lgcrrp_scheme || fail "from 40 still names the lgcrrp_scheme gate after its threshold came back"
# a gazetteer reload (etl/gz/swap.sql: a new schema renamed in)
db -c "create schema gz_next" -c "create table gz_next.source (source_id text primary key)" \
   -c "drop schema gz cascade" -c "alter schema gz_next rename to gz" >/dev/null
pass 36   # the gazetteer is read from step 36 on
refuses 37 'step 36_locate read gz' 'from 37 after a gazetteer reload'
MARKS="$(from_marks)"; renote

# the kept copies
db -c "delete from bld.keep36_bld_record_place where record_id = 'T-2'" >/dev/null
refuses 36 'the kept copy bld.keep36_bld_record_place has 1 rows, not 2 \(latest start that takes this: from 35\)' 'a kept copy cut short'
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
# a full build that could not read its marks (build.sh notes no_marks and goes on)
from_record "$RUN" full '{"no_marks": "from_marks failed"}' "${steps[@]}"
refuses 36 'run full-test could not note what it read from outside the build' 'a build noted without marks'
from_record "$RUN" full "$MARKS" "${steps[@]}"
pass 36

# fail closed: a check that cannot read the database refuses
db -c "alter table app.loc_gate rename to loc_gate_away" >/dev/null
refuses 36 'from_marks failed' 'the marks cannot be read'
db -c "alter table app.loc_gate_away rename to loc_gate" >/dev/null
db -c "alter table bld.build_run rename column marks to marks_away" >/dev/null
refuses 36 'the safety check could not read the database' 'the main check query fails'
db -c "alter table bld.build_run rename column marks_away to marks" >/dev/null
pass 36

# a reader holding a view the rules check replaces: the check gives up after 3 s and refuses
db -c "begin" -c "lock table etl.v_tender_record in access share mode" -c "select pg_sleep(8)" -c "commit" >/dev/null &
sleep 1
refuses 36 'the rules in etl/build do not install: .*lock timeout' 'a view locked by a reader'
wait
pass 36

# the restore: a fresh pub_next with the copied tables (keys, indexes, comment, foreign keys) and the kept one
from_prepare 36 from36-test
got="$(db -At -c "select (select count(*) from pub_next.record) || ' ' || (select count(*) from bld.record_place) || ' '
                    || (select string_agg(indexname, ',' order by indexname) from pg_indexes where schemaname = 'pub_next' and tablename = 'record') || ' '
                    || coalesce(obj_description('pub_next.record'::regclass, 'pg_class'), '-') || ' '
                    || (select count(*) from pg_constraint where connamespace = 'pub_next'::regnamespace and contype = 'f')")"
[[ "$got" == "2 2 record_pkey,record_work one row per source record 2" ]] || fail "prepare made: $got"
# a kept pub_next table (road, from 36 on, changed by step 36): its rows from the kept copy, its
# shape (key and index names, foreign keys) from the live pub
db -c "insert into bld.keep36_pub_next_road values ('414', 'D-1')" >/dev/null
from_prepare 36 from36-test >/dev/null 2>&1
got="$(db -At -c "select (select count(*) from pub_next.road) || ' ' || (select count(*) from pub_next.road_unit) || ' '
                    || (select string_agg(indexname, ',' order by indexname) from pg_indexes where schemaname = 'pub_next' and tablename = 'road') || ' '
                    || (select string_agg(conname, ',' order by conname) from pg_constraint where conrelid = 'pub_next.road'::regclass and contype = 'f')")"
[[ "$got" == "2 1 road_pkey road_upazila_id_fkey" ]] || fail "prepare restored road as: $got"
db -c "delete from bld.keep36_pub_next_road where road_code = '414'" >/dev/null
# a table the plan copies that the live pub lacks: refused (only loc_backtest may be missing)
db -c "alter table pub.road rename to road_away" >/dev/null
if from_prepare 36 from36-test >/dev/null 2>&1; then fail "prepare went on without pub.road"; fi
db -c "alter table pub.road_away rename to road" >/dev/null
from_prepare 36 from36-test >/dev/null 2>&1   # (pub_next whole again, as a build would leave it)
renote

# an unverified build is marked, and swap.sh refuses it (on this database: DESHMAP_SWAP_DB)
mkdir -p "$S/export"
from_prepare 36 from36-unv unverified >/dev/null 2>&1
db -c "create table pub_next.build_info (built_at timestamptz, build_id text, build_mode text, steps jsonb)" \
   -c "insert into pub_next.build_info (built_at) values (now())" >/dev/null
from_publish from36-unv unverified
out="$(env -u DESHMAP_LOCK_HELD DESHMAP_EXPORT_DIR="$S/export" DESHMAP_SWAP_DB="$FROM_DB" bash "$HERE/swap.sh" 2>&1 || true)"
grep -q 'it is never swapped' <<<"$out" || fail "swap.sh on an unverified pub_next: $out"
db -c "comment on schema pub_next is null" >/dev/null
out="$(env -u DESHMAP_LOCK_HELD DESHMAP_EXPORT_DIR="$S/export" DESHMAP_SWAP_DB="$FROM_DB" bash "$HERE/swap.sh" 2>&1 || true)"
grep -q 'it is never swapped' <<<"$out" || fail "swap.sh on build_mode unverified: $out"
[[ "$(db -At -c "select to_regnamespace('pub_next') is not null and to_regnamespace('pub') is not null")" == t ]] || fail "swap.sh moved a schema"

# refresh.sh and build.sh refuse the unsafe forms before they do anything (without the lock flag
# and with a private lock file, so a guard that regressed cannot reach the live database)
printf 'DESHMAP_EXPORT_DIR=%s\n' "$S/export" > "$S/env"
nolock() { env -u DESHMAP_LOCK_HELD -u DESHMAP_EXPORT_DIR -u DESHMAP_FROM_UNVERIFIED -u DESHMAP_RUN_ID -u DESHMAP_FROM_PREPARED "$@"; }
out="$(nolock DESHMAP_ENV="$S/env" bash "$HERE/../refresh.sh" from 36 --unverified 2>&1 || true)"
grep -q 'only goes with --build-only' <<<"$out" || fail "--unverified without --build-only: $out"
out="$(nolock DESHMAP_ENV="$S/env" bash "$HERE/../refresh.sh" from 3x 2>&1 || true)"
grep -q 'usage: etl/refresh.sh from NN' <<<"$out" || fail "from 3x: $out"
out="$(nolock DESHMAP_EXPORT_DIR="$S/export" DESHMAP_RUN_ID=x bash "$HERE/build.sh" --resume 36 2>&1 || true)"
grep -q -- '--resume is for' <<<"$out" || fail "build.sh --resume by hand: $out"

echo "from.test.sh: passed"
