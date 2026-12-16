#!/usr/bin/env bash
# Builds every pub table in the staging schema pub_next from src, so the site never sees a
# half-built copy; etl/check/run.sh then checks pub_next and etl/build/swap.sh puts it in place.
#
#   set -a; . ~/services/deshmap/deshmap.env; set +a
#   etl/build/build.sh                 # places + every step
#   etl/build/build.sh --from 40       # keep pub_next, run steps 40 onwards (development)
#   etl/build/build.sh --only 35       # run one step (development)
#   LOC_EVAL=1 etl/build/build.sh --only 36   # step 36 with the location back-test (docs/LOCATE.md
#                                             "Gates"; scored and recorded by scripts/loc-eval.ts)
#
#   BUILD_PLACES=copy    take place, place_alias and road from the live pub instead of running
#                        etl/places/run.sh (development; the nightly run rebuilds them)
#
# Steps are the files NN_name.sql in this folder, run in name order. Each prints its row counts;
# this script prints the seconds. The rules (schema etl) are tested before anything is built.
set -euo pipefail

# The refresh lock (etl/refresh.sh holds it and says so in DESHMAP_LOCK_HELD): run by hand, this
# waits for a nightly refresh or an hourly update to finish instead of running beside it.
if [[ -z "${DESHMAP_LOCK_HELD:-}" ]]; then
  : "${DESHMAP_EXPORT_DIR:?DESHMAP_EXPORT_DIR is not set (source the settings file first)}"
  exec 9>"$DESHMAP_EXPORT_DIR/.refresh.lock"
  flock -w 7200 9 || { echo "$(basename "$0"): another refresh held the lock for two hours" >&2; exit 1; }
  export DESHMAP_LOCK_HELD=1
fi

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ETL_DIR="$(cd "$HERE/.." && pwd)"
FROM=""; ONLY=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --from) FROM="$2"; shift 2 ;;
    --only) ONLY="$2"; shift 2 ;;
    *) echo "build.sh: unknown argument $1" >&2; exit 2 ;;
  esac
done

# No parallel hash joins: on the big joins they outgrow the container's 1 GB of shared memory
# ("could not resize shared memory segment"); workers still scan in parallel.
dm() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning -c enable_parallel_hash=off" deshmap-pg \
         psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d deshmap "$@"; }
log() { printf '%s %s\n' "$(TZ=Asia/Dhaka date '+%F %T')" "$*" >&2; }
T_ALL=$SECONDS

run_sql() {  # run_sql FILE
  local t0=$SECONDS
  log "build: $(basename "$1")"
  dm -v loc_eval="${LOC_EVAL:-0}" -f - < "$1"
  log "build: $(basename "$1") done in $((SECONDS - t0)) s"
}

run_sql "$HERE/00_rules.sql"
run_sql "$HERE/loc_agent_rules.sql"   # the agent-session rules (method 7) that steps 36 and 37 call
run_sql "$HERE/hooks/site_place_key.sql"   # citizen confirmation (method 8): the key rule and
run_sql "$HERE/hooks/site_confirm.sql"      # etl.apply_site_confirm(), which step 38 calls
run_sql "$HERE/test_rules.sql"
"$HERE/test_work_type.sh"
"$HERE/test_locate_fixtures.sh"
run_sql "$HERE/views.sql"
# the views over src must not outlive the build (they would block the next copy into src)
trap 'dm -c "drop view if exists etl.v_tender_record, etl.v_tender_plan" >/dev/null 2>&1 || true' EXIT

if [[ -z "$FROM" && -z "$ONLY" ]]; then
  dm -c "drop schema if exists pub_next cascade" -c "create schema pub_next"
  t0=$SECONDS
  if [[ "${BUILD_PLACES:-run}" == copy ]]; then
    log "build: places copied from pub (BUILD_PLACES=copy)"
    dm -f - < "$HERE/places_copy.sql"
  else
    log "build: places -> pub_next (etl/places/run.sh)"
    "$ETL_DIR/places/run.sh" pub_next
  fi
  log "build: places done in $((SECONDS - t0)) s"
fi

for f in "$HERE"/[0-9][0-9]_*.sql; do
  n="$(basename "$f" | cut -c1-2)"
  [[ "$n" == 00 ]] && continue
  [[ -n "$ONLY" && "$n" != "$ONLY" ]] && continue
  [[ -n "$FROM" && "$n" < "$FROM" ]] && continue
  run_sql "$f"
done

log "build: pub_next built in $((SECONDS - T_ALL)) s"
