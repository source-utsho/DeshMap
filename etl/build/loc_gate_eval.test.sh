#!/usr/bin/env bash
# Tests etl/build/loc_gate_eval.sh in a throwaway database (card AH1): migrations applied from this
# tree, then every judged threshold shape checked at its bar, most of them with LOC_GATE_ROLLBACK=1
# so nothing is recorded, and the gate agent_site_about (migration 312) from closed through a passing
# and a failing read, with the guard refusing to open it without a passing measurement of itself.
# Never touches deshmap.
#
#   set -a; . ~/services/deshmap/deshmap.env; set +a      # DATABASE_URL, for the migrations
#   etl/build/loc_gate_eval.test.sh [deshmap_test_<name>]  # default deshmap_test_gate_eval
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
DB="${1:-deshmap_test_gate_eval}"
[[ "$DB" =~ ^deshmap_test_[a-z0-9_]+$ ]] || { echo "the test database must be deshmap_test_<name>" >&2; exit 2; }
: "${DATABASE_URL:?DATABASE_URL is not set (source the settings file first)}"
adm() { docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -U deshmap -d postgres "$@"; }
q() { docker exec -i deshmap-pg psql -X -q -At -v ON_ERROR_STOP=1 -U deshmap -d "$DB" "$@"; }
adm -c "drop database if exists $DB" -c "create database $DB" >/dev/null
trap 'adm -c "drop database if exists $DB" >/dev/null 2>&1 || true' EXIT
TEST_URL="$(node -e 'const u=new URL(process.env.DATABASE_URL);u.pathname="/"+process.argv[1];console.log(u.toString())' "$DB")"
(cd "$ROOT" && DATABASE_URL="$TEST_URL" pnpm -s exec tsx scripts/migrate.ts >/dev/null)

bad=0; n=0
ok() { n=$((n + 1)); echo "ok   $1"; }
no() { n=$((n + 1)); bad=$((bad + 1)); echo "FAIL $1"; }
# judged <expected t|f> <label> <method> <n_eval> <n_hit> [detail]: one call, its `passed`
judged() {
  local want="$1" label="$2" method="$3" ne="$4" nh="$5" detail="${6:-{\}}" out got
  out="$(LOC_GATE_DB="$DB" LOC_GATE_ROLLBACK="${RB:-1}" "$HERE/loc_gate_eval.sh" "$method" test "$ne" "$nh" "$label" "$detail" 2>&1)" || true
  got="$(awk -F'|' -v m="$method" '{ k = $1; gsub(/ /, "", k) } k == m { v = $NF; gsub(/ /, "", v); print v }' <<<"$out")"
  if [[ "$got" == "$want" ]]; then ok "$label → $want"; else no "$label: expected $want, got '${got:-$out}'"; fi
}
st() {  # st nsdi:140:1 osm:30:0 … → the detail's strata
  local parts=() kv
  for kv in "$@"; do IFS=: read -r k nn w <<<"$kv"; parts+=("\"$k\":{\"n\":$nn,\"wrong\":$w}"); done
  local IFS=,; echo "{\"strata\":{${parts[*]}}}"
}

# --- the gate as migration 312 creates it ------------------------------------------------------
row="$(q -c "select enabled, method_no, last_eval_id is null, threshold ->> 'wilson_lo', threshold ->> 'stratum_wrong_max',
                    threshold ->> 'stratum_n_min', threshold -> 'lists' from app.loc_gate where method = 'agent_site_about'")"
[[ "$row" == 'f|7|t|0.92|2|30|["nsdi", "osm", "dghs_loc"]' ]] && ok "agent_site_about created closed, method 7, its bar" || no "gate row: $row"
if q -c "update app.loc_gate set enabled = true where method = 'agent_site_about'" >/dev/null 2>&1; then
  no "the guard let agent_site_about open with no measurement"
else ok "the guard refuses to open agent_site_about with no measurement"; fi

# --- every existing threshold shape is judged as before (nothing recorded) -----------------------
judged t "agent_site: 192 of 200 meets wilson_lo 0.92" agent_site 200 192
judged f "agent_site: 191 of 200 is under wilson_lo 0.92" agent_site 200 191
judged t "agent_site: strata in the detail are not judged where the bar names none" agent_site 200 192 "$(st nsdi:200:8)"
judged t "gazetteer_b: 290 of 300" gazetteer_b 300 290
judged f "gazetteer_b: 299 of 299 is under n_min 300" gazetteer_b 299 299
judged t "lgcrrp_scheme: 192 of 200" lgcrrp_scheme 200 192
judged f "lgcrrp_scheme: 191 of 200" lgcrrp_scheme 200 191
judged t "road_code_derived: 192 of 200" road_code_derived 200 192
judged f "road_code_derived: 191 of 200" road_code_derived 200 191
judged f "road_code_derived: 199 of 199 is under n_min 200" road_code_derived 199 199
judged t "compound: 95 of 100, typed_conflict 0.04" compound 100 95 '{"typed_conflict":0.04}'
judged f "compound: 95 of 100, typed_conflict 0.06" compound 100 95 '{"typed_conflict":0.06}'
judged f "compound: 95 of 100, no typed_conflict" compound 100 95
judged t "purchase: 97 of 100" purchase 100 97
judged f "purchase: 96 of 100" purchase 100 96
judged t "typed_coords: parser 119 of 119" typed_coords 119 119
judged f "typed_coords: parser 98 of 100" typed_coords 100 98

# --- agent_site_about: the pre-registered read (nothing recorded) -------------------------------
A=agent_site_about
judged t "about: 200 of 200, no list wrong" $A 200 200 "$(st nsdi:140:0 osm:30:0 dghs_loc:30:0)"
judged t "about: 194 of 200, 2 wrong in each list" $A 200 194 "$(st nsdi:140:2 osm:30:2 dghs_loc:30:2)"
judged t "about: 294 of 300, 2 wrong in each list" $A 300 294 "$(st nsdi:240:2 osm:30:2 dghs_loc:30:2)"
judged f "about: 195 of 200 but OpenStreetMap 3 wrong" $A 200 195 "$(st nsdi:140:1 osm:30:3 dghs_loc:30:1)"
judged f "about: 196 of 200 but DGHS 3 wrong" $A 200 196 "$(st nsdi:140:1 osm:30:0 dghs_loc:30:3)"
judged f "about: 192 of 200, NSDI 4 wrong" $A 200 192 "$(st nsdi:140:4 osm:30:2 dghs_loc:30:2)"
judged f "about: 191 of 200" $A 200 191 "$(st nsdi:140:5 osm:30:2 dghs_loc:30:2)"
judged f "about: 194 of 200 with no strata" $A 200 194
judged f "about: 196 of 200 with DGHS missing" $A 200 196 "$(st nsdi:170:2 osm:30:2)"
judged f "about: 194 of 200 with OpenStreetMap under its floor of 30" $A 200 194 "$(st nsdi:141:2 osm:29:2 dghs_loc:30:2)"
judged f "about: strata that add up to 160 read, not 200" $A 200 194 "$(st nsdi:100:2 osm:30:2 dghs_loc:30:2)"
judged f "about: strata with 6 wrong for 4 wrong overall" $A 200 196 "$(st nsdi:140:2 osm:30:2 dghs_loc:30:2)"
judged f "about: 199 of 199 is under n_min 200" $A 199 199 "$(st nsdi:139:0 osm:30:0 dghs_loc:30:0)"
judged f "about: a stratum for a list that may not draw" $A 200 194 "$(st nsdi:110:2 osm:30:2 dghs_loc:30:2 lged_edu:30:0)"
judged f "about: a count written as text" $A 200 200 '{"strata":{"nsdi":{"n":"140","wrong":0},"osm":{"n":30,"wrong":0},"dghs_loc":{"n":30,"wrong":0}}}'
judged f "about: a stratum with no wrong count" $A 200 200 '{"strata":{"nsdi":{"n":140},"osm":{"n":30,"wrong":0},"dghs_loc":{"n":30,"wrong":0}}}'
judged f "about: strata not an object" $A 200 200 '{"strata":[{"n":200,"wrong":0}]}'
[[ "$(q -c "select (select count(*) from app.loc_gate_eval) || '|' || (select enabled::text from app.loc_gate where method = '$A')")" == '0|false' ]] \
  && ok "the rolled-back calls recorded nothing and left the gate closed" || no "rolled-back calls left a trace"

# DGHS left out by a later migration (SPEC decision D1): the bar follows the threshold's lists
q -c "update app.loc_gate set threshold = jsonb_set(threshold, '{lists}', '[\"nsdi\",\"osm\"]') where method = '$A'" >/dev/null
judged t "about without DGHS: 196 of 200 over NSDI and OpenStreetMap" $A 200 196 "$(st nsdi:170:2 osm:30:2)"
judged f "about without DGHS: a DGHS stratum is refused" $A 200 194 "$(st nsdi:140:2 osm:30:2 dghs_loc:30:2)"
# an empty list of lists allows no stratum at all (it does not switch the key check off)
q -c "update app.loc_gate set threshold = jsonb_set(threshold, '{lists}', '[]') where method = '$A'" >/dev/null
judged f "about with lists []: any stratum is refused" $A 200 200 "$(st nsdi:200:0)"
q -c "update app.loc_gate set threshold = jsonb_set(threshold, '{lists}', '[\"nsdi\",\"osm\",\"dghs_loc\"]') where method = '$A'" >/dev/null

# --- recorded: a passing read opens the gate, a failing one closes it ---------------------------
RB=0 judged t "about, recorded: 194 of 200 opens the gate" $A 200 194 "$(st nsdi:140:2 osm:30:2 dghs_loc:30:2)"
[[ "$(q -c "select enabled from app.loc_gate where method = '$A'")" == t ]] && ok "the gate is open on the passing read" || no "the gate did not open"
RB=0 judged f "about, recorded: 195 of 200 with OpenStreetMap 3 wrong closes it" $A 200 195 "$(st nsdi:140:1 osm:30:3 dghs_loc:30:1)"
[[ "$(q -c "select enabled from app.loc_gate where method = '$A'")" == f ]] && ok "the gate is closed on the failing read" || no "the gate stayed open"
if q -c "update app.loc_gate set enabled = true where method = '$A'" >/dev/null 2>&1; then
  no "the guard let agent_site_about open on a failing measurement"
else ok "the guard refuses to open agent_site_about on a failing measurement"; fi
[[ "$(q -c "select count(*) from app.loc_gate_eval where method = '$A'")" == 2 ]] && ok "two reads recorded" || no "reads recorded: wrong count"

# --- the settings say what they did, and refuse what they cannot do ------------------------------
# refused: exit 2 with the message, nothing run
refused() {  # refused <label> <expected stderr part> <command...>
  local label="$1" want="$2" out rc; shift 2
  out="$("$@" 2>&1)" && rc=0 || rc=$?
  if [[ $rc -eq 2 && "$out" == *"$want"* ]]; then ok "$label"; else no "$label: exit $rc, '$out'"; fi
}
refused "a LOC_GATE_DB that is not deshmap or deshmap_test* is refused" "LOC_GATE_DB must be" \
  env LOC_GATE_DB=postgres "$HERE/loc_gate_eval.sh" purchase test 100 97 "x"
refused "a LOC_GATE_DB like deshmap_live is refused" "LOC_GATE_DB must be" \
  env LOC_GATE_DB=deshmap_live "$HERE/loc_gate_eval.sh" purchase test 100 97 "x"
refused "LOC_GATE_ROLLBACK other than 0 or 1 is refused" "LOC_GATE_ROLLBACK is 0 or 1" \
  env LOC_GATE_DB="$DB" LOC_GATE_ROLLBACK=yes "$HERE/loc_gate_eval.sh" purchase test 100 97 "x"
# the gold branch would record through DATABASE_URL: pointed at the test database, in case it ran
refused "gold is refused while LOC_GATE_DB is set" "unset LOC_GATE_DB and LOC_GATE_ROLLBACK" \
  env DATABASE_URL="$TEST_URL" LOC_GATE_DB="$DB" "$HERE/loc_gate_eval.sh" gold agent_site
refused "gold is refused while LOC_GATE_ROLLBACK is set, even to 0" "unset LOC_GATE_DB and LOC_GATE_ROLLBACK" \
  env DATABASE_URL="$TEST_URL" LOC_GATE_ROLLBACK=0 "$HERE/loc_gate_eval.sh" gold agent_site
err="$(LOC_GATE_DB="$DB" LOC_GATE_ROLLBACK=1 "$HERE/loc_gate_eval.sh" purchase test 100 97 "x" 2>&1 >/dev/null)"
[[ "$err" == *"ROLLED BACK: nothing recorded"* ]] && ok "a rolled-back call says so on stderr" || no "rolled-back stderr: '$err'"
err="$(LOC_GATE_DB="$DB" "$HERE/loc_gate_eval.sh" purchase test 100 97 "x" 2>&1 >/dev/null)"
[[ "$err" == *"recorded in $DB, not live"* ]] && ok "a call recorded in a test database says so on stderr" || no "test-database stderr: '$err'"
[[ "$(q -c "select count(*) from app.loc_gate_eval")" == 3 ]] && ok "only the recorded calls left rows" || no "eval rows: wrong count"

echo "$((n - bad)) of $n passed"
[[ $bad -eq 0 ]]
