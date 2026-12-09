# Shared by etl/refresh.sh. Sourced, not run.
# Settings come from the private settings file; nothing here prints or stores their values.

set -euo pipefail

# -P: the release folder itself, not the ~/services/deshmap/app link, so a deploy that switches the
# link during a refresh does not change the scripts the rest of the refresh runs (review round 4).
ETL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
DESHMAP_ENV="${DESHMAP_ENV:-$HOME/services/deshmap/deshmap.env}"
set -a
# shellcheck disable=SC1090
. "$DESHMAP_ENV"
set +a
: "${DESHMAP_EXPORT_DIR:?DESHMAP_EXPORT_DIR is not set in $DESHMAP_ENV}"

WH_CONTAINER="${DESHMAP_WH_CONTAINER:-deshloop-collections-pg16}"
WH_DB="${DESHMAP_WH_DB:-deshloop_source}"
WH_USER="${DESHMAP_WH_USER:-planning_reader}"
WH_STATEMENT_TIMEOUT="${DESHMAP_WH_STATEMENT_TIMEOUT:-30min}"
# A warehouse builder swapping a table in needs an exclusive lock; wait this long, then retry
# later rather than queue behind it.
WH_LOCK_TIMEOUT="${DESHMAP_WH_LOCK_TIMEOUT:-20s}"
DM_CONTAINER="${DESHMAP_PG_CONTAINER:-deshmap-pg}"
DM_DB="${DESHMAP_PG_DB:-deshmap}"
DM_USER="${DESHMAP_PG_USER:-deshmap}"

EXPORT_NEXT="$DESHMAP_EXPORT_DIR/next"
EXPORT_CURRENT="$DESHMAP_EXPORT_DIR/current"
EXPORT_TENDERS="$DESHMAP_EXPORT_DIR/tenders"
ETL_LOG_DIR="$DESHMAP_EXPORT_DIR/log"

if command -v pigz >/dev/null 2>&1; then GZIP_CMD=(pigz -4 -p 4); else GZIP_CMD=(gzip -4); fi

log() { printf '%s %s\n' "$(TZ=Asia/Dhaka date '+%F %T')" "$*" >&2; }
die() { log "FAILED: $*"; exit 1; }
now_s() { date +%s.%N; }
# elapsed START -> seconds with one decimal
elapsed() { awk -v a="$1" -v b="$(now_s)" 'BEGIN { printf "%.1f", b - a }'; }

# The only way the warehouse is touched: read-only transaction, statement and lock timeouts.
wh_psql() {
  docker exec -i \
    -e PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=$WH_STATEMENT_TIMEOUT -c lock_timeout=$WH_LOCK_TIMEOUT" \
    "$WH_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U "$WH_USER" -d "$WH_DB" "$@"
}

# DeshMap's own database (local socket inside its container, no password involved).
dm_psql() {
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning" \
    "$DM_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U "$DM_USER" -d "$DM_DB" "$@"
}
dm_value() { dm_psql -At -c "$1"; }

# objects -> the names in lib/objects.tsv, in order
objects() { grep -v '^#' "$ETL_DIR/lib/objects.tsv" | cut -f1; }
object_field() { awk -F'\t' -v n="$1" -v f="$2" '$1 == n { print $f }' "$ETL_DIR/lib/objects.tsv"; }

# export_object NAME SQL_FILE OUT_FILE [psql -v assignments…]
# Runs one COPY (select …) TO STDOUT on the warehouse and writes OUT_FILE (csv.gz) and
# OUT_FILE.rows (number of records). Two retries with a pause; never two exports at once.
export_object() {
  local name="$1" sql_file="$2" out="$3"; shift 3
  local vars=() v attempt rc pause
  for v in "$@"; do vars+=(-v "$v"); done
  [[ -f "$sql_file" ]] || die "no export file $sql_file"
  for attempt in 1 2 3; do
    rm -f "$out.tmp" "$out.rows"
    set +e
    { printf 'COPY (\n'; cat "$sql_file"; printf '\n) TO STDOUT WITH (FORMAT csv, HEADER);\n'; } \
      | wh_psql "${vars[@]}" -f - \
      | nice -n 10 python3 -I "$ETL_DIR/lib/csvcount.py" "$out.rows" \
      | nice -n 10 "${GZIP_CMD[@]}" > "$out.tmp"
    rc="${PIPESTATUS[*]}"
    set -e
    if [[ "$rc" == "0 0 0 0" && -s "$out.rows" ]]; then
      mv "$out.tmp" "$out"
      return 0
    fi
    rm -f "$out.tmp" "$out.rows"
    if (( attempt < 3 )); then
      # Longer second pause: a warehouse rebuild (04:00-06:00 Asia/Dhaka) holds locks for minutes.
      pause=$(( attempt == 1 ? ${DESHMAP_RETRY_PAUSE_1:-60} : ${DESHMAP_RETRY_PAUSE_2:-600} ))
      log "export $name: attempt $attempt failed (exit codes $rc); retrying in ${pause}s"
      sleep "$pause"
    fi
  done
  log "export $name: failed three times (exit codes $rc)"
  return 1
}
