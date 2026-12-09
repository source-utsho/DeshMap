#!/usr/bin/env bash
# The place spine: exports the place sources, loads schema src, builds <schema>.place,
# <schema>.place_alias and <schema>.road, checks them, and only then swaps them in.
#
#   set -a; . ~/services/deshmap/deshmap.env; set +a
#   etl/places/run.sh [target_schema]          # default: pub
#
#   PLACES_SKIP_EXPORT=1   reuse the files already in $DESHMAP_EXPORT_DIR/places (no warehouse access)
#   PLACES_COD_AB_ZIP, PLACES_ENGINE_SHAPES    override the outline files read from disk
#
# Safe to run again: everything it makes is dropped and rebuilt. If a check fails the previous
# tables stay as they were, the new ones are left as <schema>.*__build for inspection, exit 1.
set -euo pipefail

SCHEMA="${1:-pub}"
if ! [[ "$SCHEMA" =~ ^[a-z_][a-z0-9_]*$ ]]; then
  echo "run.sh: schema name must be lower-case letters, digits and underscores" >&2
  exit 2
fi
: "${DESHMAP_EXPORT_DIR:?DESHMAP_EXPORT_DIR is not set (source the settings file first)}"

# The refresh lock (etl/refresh.sh and etl/build/build.sh hold it and say so in
# DESHMAP_LOCK_HELD): run by hand, this waits for a nightly refresh, a build or an hourly update
# to finish instead of racing it - it replaces src place tables and swaps into $SCHEMA.
if [[ -z "${DESHMAP_LOCK_HELD:-}" ]]; then
  exec 9>"$DESHMAP_EXPORT_DIR/.refresh.lock"
  flock -w 7200 9 || { echo "run.sh: another refresh held the lock for two hours" >&2; exit 1; }
  export DESHMAP_LOCK_HELD=1
fi

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$DESHMAP_EXPORT_DIR/places"
COD_AB_ZIP="${PLACES_COD_AB_ZIP:-$HOME/data/raw/geospatial-land/hdx/boundaries/legacy-vault/cod_ab__bgd_admin_boundaries.geojson.zip}"
ENGINE_SHAPES="${PLACES_ENGINE_SHAPES:-$HOME/code/deshbid-engine/engine/build/work_location_shapes.json}"

psql_dm() {
  docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -U deshmap -d deshmap "$@"
}
sql_file() {   # sql_file <file> [psql args…]
  local file="$1"; shift
  psql_dm "$@" -f - < "$HERE/$file"
}
step() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

T0=$SECONDS

for f in "$COD_AB_ZIP" "$ENGINE_SHAPES"; do
  [ -r "$f" ] || { echo "run.sh: cannot read $f" >&2; exit 1; }
done

if [ "${PLACES_SKIP_EXPORT:-0}" = "1" ]; then
  step "export skipped; using files from $(cat "$OUT/exported_at" 2>/dev/null || echo 'an unknown time')"
else
  step "export from the warehouse (read-only)"
  "$HERE/export.sh"
fi
for t in area area_alias hdx_admin_unit hdx_admin_population hdx_boundary_shape lged_road_segments work_location_road; do
  [ -s "$OUT/$t.csv.gz" ] || { echo "run.sh: missing export $t.csv.gz" >&2; exit 1; }
done

step "load schema src"
sql_file load_src.sql
for t in area area_alias hdx_admin_unit hdx_admin_population hdx_boundary_shape lged_road_segments work_location_road; do
  zcat "$OUT/$t.csv.gz" | psql_dm -c "\\copy src.${t}__load from stdin with (format csv, header)"
done
for level in 1 2 3; do
  python3 -I "$HERE/shapes.py" cod_ab "$COD_AB_ZIP" "$level" | psql_dm -c "\\copy src.cod_ab_shape__load from stdin with (format csv, header)"
done
python3 -I "$HERE/shapes.py" engine "$ENGINE_SHAPES" | psql_dm -c "\\copy src.engine_shape__load from stdin with (format csv, header)"
sql_file load_src_finish.sql

step "dm_norm and its tests"
sql_file dm_norm.sql
sql_file dm_norm_test.sql

step "build $SCHEMA.place"
sql_file build_place.sql -v schema="$SCHEMA"
step "build $SCHEMA.place_alias"
sql_file build_alias.sql -v schema="$SCHEMA"
step "build $SCHEMA.road"
sql_file build_road.sql -v schema="$SCHEMA"

step "check"
sql_file check.sql -v schema="$SCHEMA" -v suffix=__build

step "swap in"
sql_file swap.sql -v schema="$SCHEMA"

step "done in $((SECONDS - T0)) s: $SCHEMA.place, $SCHEMA.place_alias, $SCHEMA.road"
