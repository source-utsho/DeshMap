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
#   (--resume NN is `etl/refresh.sh from NN`'s: steps NN onwards on the pub_next it prepared)
#
#   BUILD_PLACES=copy    take place, place_alias and road from the live pub instead of running
#                        etl/places/run.sh (development; the nightly run rebuilds them)
#
# Steps are the files NN_name.sql in this folder, run in name order. Each prints its row counts;
# this script prints the seconds. The rules (schema etl) are tested before anything is built.
# After each step it notes which run made it (bld.step_run), and just before each step that
# `from` can start at it keeps a copy of the tables a later step changes (etl/build/from.sh).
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
# shellcheck source=from.sh
. "$HERE/from.sh"
FROM=""; ONLY=""; MODE=full
while [[ $# -gt 0 ]]; do
  case "$1" in
    --from) FROM="$2"; MODE=dev; shift 2 ;;
    --only) ONLY="$2"; MODE=dev; shift 2 ;;
    --resume)
      FROM="$2"; MODE=from; shift 2
      # (steps run here count as the live build's own once swapped: so only on the pub_next and
      # bld that `etl/refresh.sh from` checked and prepared for this very run)
      [[ -n "${DESHMAP_RUN_ID:-}" && "${DESHMAP_FROM_PREPARED:-}" == "$DESHMAP_RUN_ID" ]] \
        || { echo "build.sh: --resume is for 'etl/refresh.sh from NN', which prepares pub_next for it" >&2; exit 2; }
      ;;
    *) echo "build.sh: unknown argument $1" >&2; exit 2 ;;
  esac
done
# A run by hand (--from, --only) or past the checks (from --unverified) is noted as such, so
# that `from` never builds on what it made.
[[ "$MODE" == from && "${DESHMAP_FROM_UNVERIFIED:-}" == 1 ]] && MODE=unverified
RUN_ID="${DESHMAP_RUN_ID:-build-$(TZ=Asia/Dhaka date +%Y%m%dT%H%M%S)}"
export DESHMAP_RUN_ID="$RUN_ID"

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

# What this run reads from outside the build, as it is before the first step reads it. The notes
# only serve `etl/refresh.sh from`: a full build that cannot make them says so and goes on (a
# missing or "no_marks" note makes every later `from` refuse); any other run stops.
noted() {  # noted WHAT CMD...: run CMD; when it fails, stop unless this is a full build
  local what="$1"; shift
  "$@" && return 0
  [[ "$MODE" == full ]] || { log "build: could not $what"; return 1; }
  log "build: could not $what; the build goes on, and 'etl/refresh.sh from' refuses until a full build notes it"
}
if ! MARKS="$(from_marks)"; then
  [[ "$MODE" == full ]] || { log "build: could not read what the build reads from outside (from_marks)"; exit 1; }
  log "build: could not read what the build reads from outside (from_marks); noted as no_marks, the build goes on"
  MARKS='{"no_marks": "from_marks failed"}'
fi
DONE=()   # the steps this run made: all noted again each time, since step 10 drops schema bld
note() { DONE+=("$1"); noted "note step $1" from_record "$RUN_ID" "$MODE" "$MARKS" "${DONE[@]}"; }
# A run that redoes some steps on the bld it finds notes them as running first, so that dying
# half-way leaves notes `from` refuses (a full build makes bld again at step 10).
if [[ -n "$ONLY" ]]; then from_invalidate "$RUN_ID" "$ONLY" only
elif [[ -n "$FROM" ]]; then from_invalidate "$RUN_ID" "$FROM"
fi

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
  note 00_places
fi

RAN=0; PREV=""
for f in "$HERE"/[0-9][0-9]_*.sql; do
  n="$(basename "$f" | cut -c1-2)"
  [[ "$n" == 00 ]] && continue
  [[ -n "$ONLY" && "$n" != "$ONLY" ]] && continue
  [[ -n "$FROM" && "$n" < "$FROM" ]] && continue
  # Kept only by a run that has itself just made the steps before n: the tables are then exactly
  # as those steps left them (a run starting at n would keep what later steps had changed).
  if [[ "$n" != "$PREV" ]] && (( RAN )) && [[ -n "$(start_field "$n" keep)" ]]; then
    t0=$SECONDS
    noted "keep the tables for 'from $n'" from_keep "$n"
    log "build: kept for 'from $n' in $((SECONDS - t0)) s"
  fi
  run_sql "$f"
  note "$(basename "$f" .sql)"
  RAN=1; PREV="$n"
done

# The run of every step, published with pub_next: `from` compares it with bld before it starts.
if [[ " ${DONE[*]} " == *" 90_search_index "* ]]; then
  noted "publish the runs of the steps in pub_next.build_info" from_publish "$RUN_ID" "$MODE"
fi

log "build: pub_next built in $((SECONDS - T_ALL)) s"
