#!/usr/bin/env bash
# DeshMap refresh.
#
#   etl/refresh.sh full      nightly: copy every source object into schema src, then run the
#                            later stages (places, build, checks, swap of pub)
#   etl/refresh.sh from NN   after a rule change in step NN: no copy, steps before NN not run (their
#                            tables taken from the live build), then steps NN on, the checks and
#                            the swap as in `full`; refuses unless that build made what it reuses
#                            and nothing it read has changed since (etl/build/from.sh)
#     … from NN --build-only               stop after the build: no checks, no swap (pub_next stays)
#     … from NN --build-only --unverified  the same past the refusals (measuring; never swaps)
#   etl/refresh.sh copy      only the copy stage of `full` (export + load src); nothing after it
#   etl/refresh.sh tenders   hourly: tenders captured since the last high-water mark, their
#                            lots, notice extras, status and plan packages, upserted into src
#   etl/refresh.sh status    what the last runs loaded (src.load_log)
#
# The warehouse is only ever read, one COPY at a time, through wh_psql in lib/common.sh.
# What each src table holds: docs/SOURCE.md.
#
# Environment (all optional):
#   DESHMAP_REUSE_EXPORTS=1   copy/full: load the files already in $DESHMAP_EXPORT_DIR/next
#                             instead of exporting again (development only)
#   DESHMAP_LOAD_JOBS=4       how many tables are loaded into DeshMap at once
#   DESHMAP_TENDER_OVERLAP    how far the hourly run looks back behind the high-water mark
#                             (default '6 hours'; upserts make the overlap harmless)

. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
REFRESH_ARGS=("$@")

LOAD_JOBS="${DESHMAP_LOAD_JOBS:-4}"
TENDER_OVERLAP="${DESHMAP_TENDER_OVERLAP:-6 hours}"
# The hourly run passes the changed tender ids to the warehouse as one array; beyond this many
# the copy is too far behind for an hourly catch-up and the nightly run has to bring it level.
TENDER_MAX_IDS=10000

# ---------------------------------------------------------------------------------------------
# shared pieces

take_lock() {  # take_lock wait|nowait
  # (re-run by the release that went live while this run waited, below: fd 9 still holds the lock)
  if [[ -n "${DESHMAP_REEXEC:-}" ]]; then export DESHMAP_LOCK_HELD=1; return; fi
  mkdir -p "$DESHMAP_EXPORT_DIR"
  exec 9>"$DESHMAP_EXPORT_DIR/.refresh.lock"
  if [[ "$1" == wait ]]; then
    flock -w 7200 9 || die "another refresh held the lock for two hours"
  else
    flock -n 9 || { log "another refresh is running; nothing done"; exit 0; }
  fi
  # A deploy holds this lock through migrate, switch, restart and its checks. A nightly run that
  # started meanwhile resolved ETL_DIR to the outgoing release and would run that release's build,
  # checks and swap against the new one's database (review round 5). Once the lock is ours, the
  # release that is live now runs the rest, with the lock (fd 9 is inherited).
  local live
  live="$(readlink -f "${DESHMAP_APP_LINK:-$HOME/services/deshmap/app}" 2>/dev/null || true)"
  if [[ -n "$live" && "$ETL_DIR" == */releases/* && "$ETL_DIR" != "$live/etl" && -f "$live/etl/refresh.sh" ]]; then
    log "the release changed while this run waited for the lock: running $live/etl/refresh.sh"
    export DESHMAP_LOCK_HELD=1 DESHMAP_REEXEC=1
    exec /bin/bash "$live/etl/refresh.sh" "${REFRESH_ARGS[@]}"
  fi
  # build.sh, swap.sh and tenders.sh take the same lock when run by hand; under this script they
  # inherit it
  export DESHMAP_LOCK_HELD=1
}

setup_db() { dm_psql -f - < "$ETL_DIR/load/_setup.sql"; }

# ddl_part NAME before|after SCHEMA -> the table definition (before the marker) or the keys,
# indexes and ANALYZE (after it), written for SCHEMA instead of src_next
ddl_part() {
  awk -v part="$2" '
    /^-- @after-copy/ { seen = 1; next }
    (part == "before" && !seen) || (part == "after" && seen) { print }
  ' "$ETL_DIR/load/$1.sql" | sed "s/\bsrc_next\./$3./g"
}

csv_header() { { gzip -dc "$1" 2>/dev/null || true; } | head -n 1; }

# copy_in FILE TABLE -> rows now in TABLE. Columns come from the file's own header, and
# HEADER MATCH makes Postgres refuse a file whose header is not exactly those columns.
copy_in() {
  local file="$1" table="$2" header
  header="$(csv_header "$file")"
  [[ -n "$header" ]] || { log "load $table: $file has no header"; return 1; }
  gzip -dc "$file" | dm_psql -c "COPY $table ($header) FROM STDIN WITH (FORMAT csv, HEADER match)"
  dm_value "select count(*) from $table"
}

# ---------------------------------------------------------------------------------------------
# full copy

# load_object NAME: file in next/ -> src_next.NAME, typed, counted, indexed.
# Runs in the background; success is the file .meta/NAME.ok.
load_object() {
  local name="$1" file="$EXPORT_NEXT/$1.csv.gz" meta="$EXPORT_NEXT/.meta" t0 exported loaded
  t0="$(now_s)"
  exported="$(cat "$file.rows")"
  dm_psql -c "drop table if exists src_next.$name"
  ddl_part "$name" before src_next | dm_psql -f -
  loaded="$(copy_in "$file" "src_next.$name")"
  if [[ "$loaded" != "$exported" ]]; then
    log "load $name: ROW COUNT DIFFERS: exported $exported, loaded $loaded"
    return 1
  fi
  ddl_part "$name" after src_next | dm_psql -f -
  echo "$loaded" > "$meta/$name.loaded"
  elapsed "$t0" > "$meta/$name.load_s"
  date -u +%FT%T.%NZ > "$meta/$name.finished"
  touch "$meta/$name.ok"
  log "load $name: $loaded rows in $(cat "$meta/$name.load_s")s"
}

copy_stage() {
  local run_id="$1" meta="$EXPORT_NEXT/.meta" name t0 failed=0 n_running
  local t_all; t_all="$(now_s)"
  log "copy $run_id: start"
  mkdir -p "$EXPORT_NEXT" "$ETL_LOG_DIR"
  rm -rf "$meta"; mkdir -p "$meta"
  # If the copy dies (an export fails for good), the loads still running in the background must
  # not go on writing into src_next behind it.
  trap 'for p in $(jobs -p); do pkill -TERM -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; done; true' EXIT
  setup_db
  dm_psql -c "drop schema if exists src_next cascade" -c "create schema src_next"

  for name in $(objects); do
    [[ -f "$ETL_DIR/load/$name.sql" ]] || die "no table definition etl/load/$name.sql"
    date -u +%FT%T.%NZ > "$meta/$name.started"
    t0="$(now_s)"
    if [[ "${DESHMAP_REUSE_EXPORTS:-0}" == 1 && -s "$EXPORT_NEXT/$name.csv.gz" && -s "$EXPORT_NEXT/$name.csv.gz.rows" ]]; then
      log "export $name: reusing the file in next/ (DESHMAP_REUSE_EXPORTS=1)"
    else
      # One export at a time: this call returns before the next one starts.
      export_object "$name" "$ETL_DIR/export/$name.sql" "$EXPORT_NEXT/$name.csv.gz" \
        || die "export $name failed; src is unchanged"
    fi
    elapsed "$t0" > "$meta/$name.export_s"
    log "export $name: $(cat "$EXPORT_NEXT/$name.csv.gz.rows") rows in $(cat "$meta/$name.export_s")s"

    # Loading goes into DeshMap's own database, so several tables load while the next export runs.
    while n_running="$(jobs -rp | wc -l)"; (( n_running >= LOAD_JOBS )); do wait -n || true; done
    ( load_object "$name" ) >> "$ETL_LOG_DIR/$run_id.load.log" 2>&1 &
  done
  wait || true

  for name in $(objects); do
    [[ -f "$meta/$name.ok" ]] || { log "load $name: FAILED (see $ETL_LOG_DIR/$run_id.load.log)"; failed=1; }
  done
  if (( failed )); then
    grep -E 'ERROR|DIFFERS|FAILED' "$ETL_LOG_DIR/$run_id.load.log" >&2 || true
    die "copy $run_id: src is unchanged; the files stay in $EXPORT_NEXT"
  fi

  # Every table arrived whole: put all of them in place in one transaction, with the log rows.
  {
    echo "begin;"
    # The build's views over src (etl/build/views.sql) are dropped after each build; one left by a
    # killed build would block replacing the src tables; so would bld.wl (30_place.sql) over
    # src.work_location.
    echo "drop view if exists etl.v_tender_record, etl.v_tender_plan, bld.wl;"
    for name in $(objects); do
      local hw; hw="$(object_field "$name" 3)"
      if [[ "$hw" == "-" ]]; then hw="null::timestamptz"; else hw="(select $hw from src.$name)"; fi
      echo "drop table if exists src.$name;"
      echo "alter table src_next.$name set schema src;"
      cat <<SQL
insert into src.load_log (run_id, mode, object, started_at, finished_at, rows_exported, rows_loaded,
                          rows_total, export_seconds, load_seconds, export_bytes, high_water, status)
select '$run_id', 'full', '$name', '$(cat "$meta/$name.started")', '$(cat "$meta/$name.finished")',
       $(cat "$EXPORT_NEXT/$name.csv.gz.rows"), $(cat "$meta/$name.loaded"), $(cat "$meta/$name.loaded"),
       $(cat "$meta/$name.export_s"), $(cat "$meta/$name.load_s"), $(stat -c %s "$EXPORT_NEXT/$name.csv.gz"),
       $hw, 'ok';
SQL
    done
    echo "commit;"
    echo "drop schema src_next cascade;"
  } | dm_psql -f -

  # next -> current: the files behind what is now in src.
  rm -rf "$meta"
  rm -rf "$EXPORT_CURRENT.old"
  [[ -d "$EXPORT_CURRENT" ]] && mv "$EXPORT_CURRENT" "$EXPORT_CURRENT.old"
  mv "$EXPORT_NEXT" "$EXPORT_CURRENT"
  rm -rf "$EXPORT_CURRENT.old"
  trap - EXIT
  log "copy $run_id: done in $(elapsed "$t_all")s"
}

# ---------------------------------------------------------------------------------------------
# later stages of the nightly run: build pub_next, check it, swap it in.
# Each stage stops the refresh on failure; until the swap succeeds the site keeps the previous
# pub. Scripts read DESHMAP_RUN_ID and the settings already exported from the settings file.

run_hook() {  # run_hook LABEL SCRIPT [args…]
  local label="$1" script="$2"; shift 2
  if [[ -x "$script" ]]; then
    log "$label: $script $*"
    "$script" "$@" || die "$label failed; pub is unchanged"
  else
    die "$label: $script is missing or not executable; pub is unchanged"
  fi
}

later_stages() {
  export DESHMAP_RUN_ID="$1"
  # 1. Build every pub table in the staging schema pub_next: the place spine first
  #    (etl/places/run.sh pub_next), then the steps etl/build/NN_*.sql in name order.
  run_hook "build" "$ETL_DIR/build/build.sh"
  # 2. Checks of DATA.md section 7 on pub_next; a failure leaves pub alone.
  run_hook "checks" "$ETL_DIR/check/run.sh" pub_next
  # 3. Swap pub_next -> pub in one transaction.
  run_hook "swap" "$ETL_DIR/build/swap.sh"
  # No bulk file is written any more (card ND1, owner 24 Dec 2026: nobody gets the data in bulk).
}

# ---------------------------------------------------------------------------------------------
# from NN: the later stages from one step on (etl/build/from.sh holds what each step leaves)

from_run() {
  local n="${1:-}" build_only=0 unverified=0 run_id reasons
  [[ "$n" =~ ^[0-9][0-9]$ ]] || die "usage: etl/refresh.sh from NN [--build-only [--unverified]]"
  shift
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --build-only) build_only=1 ;;
      --unverified) unverified=1 ;;
      *) die "from: unknown argument $1" ;;
    esac
    shift
  done
  # A build past the refusals may mix two builds' tables: it is for measuring, never for the site.
  (( unverified && ! build_only )) && die "from: --unverified only goes with --build-only (an unverified build is never checked or swapped)"
  take_lock wait
  run_id="from$n-$(stamp)"
  log "from $n $run_id: start"
  # shellcheck source=build/from.sh
  . "$ETL_DIR/build/from.sh"
  reasons="$(from_check "$n")" || reasons+="${reasons:+$'\n'}the safety check failed: refusing"
  if [[ -n "$reasons" ]]; then
    printf '%s\n' "$reasons" | sed 's/^/  /' >&2
    if (( unverified )); then
      log "from $n: UNVERIFIED: going on past the refusals above (--unverified); this pub_next is not checked and never swapped"
    else
      die "from $n refused (above); nothing was changed. 'etl/refresh.sh full' rebuilds everything"
    fi
  fi
  # (only this command line says unverified: never a variable left in the environment)
  unset DESHMAP_FROM_UNVERIFIED
  if (( unverified )); then from_prepare "$n" "$run_id" unverified; else from_prepare "$n" "$run_id"; fi
  export DESHMAP_RUN_ID="$run_id" DESHMAP_FROM_PREPARED="$run_id"
  if (( unverified )); then export DESHMAP_FROM_UNVERIFIED=1; fi
  run_hook "build" "$ETL_DIR/build/build.sh" --resume "$n"
  if (( build_only )); then
    log "from $n $run_id: built; NOT CHECKED AND NOT SWAPPED (--build-only): pub is unchanged, pub_next is left as built"
    return
  fi
  run_hook "checks" "$ETL_DIR/check/run.sh" pub_next
  run_hook "swap" "$ETL_DIR/build/swap.sh"
  log "from $n $run_id: finished"
}

# ---------------------------------------------------------------------------------------------
# hourly tenders

# stage_incr NAME FILE: FILE -> src_incr.NAME (same columns and generated columns as src.NAME)
stage_incr() {
  local name="$1" file="$2" exported loaded
  exported="$(cat "$file.rows")"
  dm_psql -c "create table src_incr.$name (like src.$name including generated)"
  loaded="$(copy_in "$file" "src_incr.$name")"
  [[ "$loaded" == "$exported" ]] || die "tenders $name: ROW COUNT DIFFERS: exported $exported, loaded $loaded"
  echo "$loaded"
}

# upsert_sql NAME FILE KEY_COLUMNS -> insert … on conflict (KEY) do update for the file's columns
upsert_sql() {
  local name="$1" cols key="$3" sets
  cols="$(csv_header "$2")"
  sets="$(tr ',' '\n' <<<"$cols" | grep -vxF -f <(tr ',' '\n' <<<"$key") | sed 's/.*/& = excluded.&/' | paste -sd, -)"
  echo "insert into src.$name ($cols) select $cols from src_incr.$name on conflict ($key) do update set $sets;"
}

tenders_run() {
  local run_id="$1" dir="$EXPORT_TENDERS" t_all name
  local since since_lot since_extra ids app_ids n_ids
  t_all="$(now_s)"
  mkdir -p "$dir" "$ETL_LOG_DIR"
  setup_db
  [[ "$(dm_value "select to_regclass('src.egp_tender_detail') is not null and to_regclass('src.egp_app_plan_line') is not null")" == t ]] \
    || die "tenders: src is empty; run 'etl/refresh.sh full' first"

  # The high-water marks are read from src itself, so they are right whatever ran last.
  since="$(dm_value "select coalesce(max(captured_at), 'epoch') - interval '$TENDER_OVERLAP' from src.egp_tender_detail")"
  since_lot="$(dm_value "select coalesce(max(captured_at), 'epoch') - interval '$TENDER_OVERLAP' from src.egp_tender_lot")"
  since_extra="$(dm_value "select coalesce(max(extracted_at), 'epoch') - interval '$TENDER_OVERLAP' from src.egp_tender_notice_extra")"
  log "tenders $run_id: notices captured after $since"

  dm_psql -c "drop schema if exists src_incr cascade" -c "create schema src_incr"
  declare -A exported started
  step_export() {  # step_export NAME SQL_FILE [vars…]
    local n="$1" f="$2"; shift 2
    started[$n]="$(date -u +%FT%T.%NZ)"
    export_object "$n" "$f" "$dir/$n.csv.gz" "$@" || die "tenders: export $n failed; src is unchanged"
    exported[$n]="$(stage_incr "$n" "$dir/$n.csv.gz")"
    log "tenders: $n ${exported[$n]} rows"
  }

  step_export egp_tender_detail "$ETL_DIR/export/tenders/egp_tender_detail.sql" "since=$since"
  n_ids="${exported[egp_tender_detail]}"
  (( n_ids <= TENDER_MAX_IDS )) \
    || die "tenders: $n_ids notices since $since is more than an hourly run takes; run 'etl/refresh.sh full'"
  ids="$(dm_value "select coalesce('{' || string_agg(tender_id::text, ',') || '}', '{}') from src_incr.egp_tender_detail")"
  app_ids="$(dm_value "select coalesce('{' || string_agg(distinct app_id, ',') || '}', '{}') from src_incr.egp_tender_detail where app_id ~ '^[0-9]+\$'")"

  step_export egp_tender_lot "$ETL_DIR/export/tenders/egp_tender_lot.sql" "ids=$ids" "since=$since_lot"
  step_export egp_tender_notice_extra "$ETL_DIR/export/tenders/egp_tender_notice_extra.sql" "ids=$ids" "since=$since_extra"
  # Status can change on any tender, old or new; the whole view is five narrow columns (1.6 s).
  step_export egp_tender_status "$ETL_DIR/export/egp_tender_status.sql"
  step_export egp_app_plan_line "$ETL_DIR/export/tenders/egp_app_plan_line.sql" "app_ids=$app_ids"
  step_export egp_app_package_official "$ETL_DIR/export/tenders/egp_app_package_official.sql" "app_ids=$app_ids"
  step_export egp_app_package_lot "$ETL_DIR/export/tenders/egp_app_package_lot.sql" "app_ids=$app_ids"

  # One transaction: readers of src see the hour's changes all at once or not at all.
  {
    echo "begin;"
    upsert_sql egp_tender_detail "$dir/egp_tender_detail.csv.gz" tender_id
    upsert_sql egp_tender_notice_extra "$dir/egp_tender_notice_extra.csv.gz" tender_id
    # A notice read again may have fewer lots than before: replace the lots as a set, but only
    # for the notices exported this hour (all their lots were exported). A lot that arrived by
    # its own captured_at alone is upserted without touching its tender's other lots.
    echo "delete from src.egp_tender_lot l where l.tender_id in (select tender_id from src_incr.egp_tender_detail);"
    upsert_sql egp_tender_lot "$dir/egp_tender_lot.csv.gz" tender_id,lot_index
    # Status: the stage holds every tender, so src is made equal to it (changed rows only).
    cat <<'SQL'
delete from src.egp_tender_status s where not exists (select 1 from src_incr.egp_tender_status n where n.tender_id = s.tender_id);
insert into src.egp_tender_status (tender_id, district_canonical, status, cancelled_at, last_observed_at)
select tender_id, district_canonical, status, cancelled_at, last_observed_at from src_incr.egp_tender_status
on conflict (tender_id) do update
  set district_canonical = excluded.district_canonical, status = excluded.status,
      cancelled_at = excluded.cancelled_at, last_observed_at = excluded.last_observed_at
  where (src.egp_tender_status.district_canonical, src.egp_tender_status.status,
         src.egp_tender_status.cancelled_at, src.egp_tender_status.last_observed_at)
        is distinct from
        (excluded.district_canonical, excluded.status, excluded.cancelled_at, excluded.last_observed_at);
-- The hourly plan export reads the base table and has no office_id: take it from the rows of
-- the same plan already held (the nightly copy sets it for every row).
update src_incr.egp_app_plan_line n
   set office_id = o.office_id
  from (select app_id, min(office_id) as office_id from src.egp_app_plan_line
         where office_id is not null and app_id in (select app_id from src_incr.egp_app_plan_line)
         group by app_id) o
 where o.app_id = n.app_id;
-- A plan package (app_id, pkg_id, pkg_type) can come back under a new warehouse id when the
-- warehouse reloads it; the old id must go or the unique key on the package refuses the new row.
delete from src.egp_app_plan_line p using src_incr.egp_app_plan_line n
 where p.app_id = n.app_id and p.pkg_id = n.pkg_id and p.pkg_type = n.pkg_type and p.id <> n.id;
SQL
    upsert_sql egp_app_plan_line "$dir/egp_app_plan_line.csv.gz" id
    upsert_sql egp_app_package_official "$dir/egp_app_package_official.csv.gz" id
    upsert_sql egp_app_package_lot "$dir/egp_app_package_lot.csv.gz" id
    for name in egp_tender_detail egp_tender_lot egp_tender_notice_extra egp_tender_status \
                egp_app_plan_line egp_app_package_official egp_app_package_lot; do
      local hw; hw="$(object_field "$name" 3)"
      if [[ "$hw" == "-" ]]; then hw="null::timestamptz"; else hw="(select $hw from src.$name)"; fi
      cat <<SQL
insert into src.load_log (run_id, mode, object, started_at, finished_at, rows_exported, rows_loaded,
                          rows_total, export_bytes, high_water, status)
select '$run_id', 'tenders', '$name', '${started[$name]}', clock_timestamp(), ${exported[$name]}, ${exported[$name]},
       (select count(*) from src.$name), $(stat -c %s "$dir/$name.csv.gz"), $hw, 'ok';
SQL
    done
    echo "commit;"
    echo "drop schema src_incr cascade;"
    echo "analyze src.egp_tender_detail; analyze src.egp_tender_lot; analyze src.egp_tender_notice_extra; analyze src.egp_tender_status;"
  } | dm_psql -f -
  log "tenders $run_id: src updated in $(elapsed "$t_all")s (${exported[egp_tender_detail]} notices)"

  # Bring pub level with src for these tenders, in place (etl/build/tenders.sh -> tenders.sql):
  # the tenders touched are those in src.egp_tender_detail with captured_at >
  # DESHMAP_TENDERS_SINCE (the previous high-water mark less the overlap), and those whose
  # cancellation changed. It holds the refresh lock this script took (DESHMAP_LOCK_HELD) and
  # refuses to run while the rules in schema etl differ from those pub was built with.
  export DESHMAP_RUN_ID="$run_id" DESHMAP_TENDERS_SINCE="$since"
  run_hook "tenders build" "$ETL_DIR/build/tenders.sh"
}

show_status() {
  # A nightly run that copied src but failed its checks leaves src newer than pub: say so.
  dm_psql -At -c "
    select case when (select max(finished_at) from src.load_log where mode = 'full')
                     > coalesce((select src_loaded_at from pub.build_info), 'epoch')
                then 'WARNING: src was copied after the live pub was built (a nightly build, check or swap failed)'
                else 'pub is built from the latest full copy of src' end
     where to_regclass('pub.build_info') is not null" || true
  dm_psql -P pager=off -c "
    select object, mode, to_char(finished_at at time zone 'Asia/Dhaka', 'YYYY-MM-DD HH24:MI') as finished_dhaka,
           rows_exported, rows_loaded, rows_total, export_seconds as exp_s, load_seconds as load_s,
           to_char(high_water at time zone 'Asia/Dhaka', 'YYYY-MM-DD HH24:MI') as high_water_dhaka
    from src.load_log
    where run_id in (select run_id from src.load_log group by run_id order by max(finished_at) desc limit ${1:-2})
    order by run_id, finished_at"
}

# ---------------------------------------------------------------------------------------------

stamp() { TZ=Asia/Dhaka date +%Y%m%dT%H%M%S; }

case "${1:-}" in
  full)
    take_lock wait
    run_id="full-$(stamp)"
    copy_stage "$run_id"
    later_stages "$run_id"
    log "full $run_id: finished"
    ;;
  from)
    from_run "${@:2}"
    ;;
  copy)
    take_lock wait
    copy_stage "full-$(stamp)"
    ;;
  tenders)
    take_lock nowait
    tenders_run "tenders-$(stamp)"
    ;;
  status)
    show_status "${2:-2}"
    ;;
  lock-check)
    # for etl/refresh.test.sh: which release's scripts a run uses once it has the lock
    take_lock nowait
    echo "$ETL_DIR"
    ;;
  *)
    sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2
    exit 2
    ;;
esac
