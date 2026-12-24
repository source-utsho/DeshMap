#!/usr/bin/env bash
# The gazetteer (schema gz, docs/LOCATE.md "The gazetteer"): exports its sources from the warehouse
# (read-only), decodes the LGED survey's legacy Bangla, builds gz_next.source and gz_next.feature,
# checks them and swaps them in as gz. Monthly or by hand; the nightly build only reads gz.
#
#   set -a; . ~/services/deshmap/deshmap.env; set +a
#   etl/gz/run.sh                 # export + build + check + swap
#   etl/gz/run.sh --skip-export   # reuse $DESHMAP_EXPORT_DIR/gz/current
#   GZ_FORCE=1 etl/gz/run.sh      # swap even when a check fails (prints why; for a reviewed change)
#
# DeshMap's own typed pins (source deshmap_pin) are read from the live pub, so run this after a
# build; it needs the rules of etl/build/00_rules.sql (etl.site_phrase, etl.inst_core, etl.compound_*) installed.
set -euo pipefail
: "${DESHMAP_EXPORT_DIR:?DESHMAP_EXPORT_DIR is not set (source the settings file first)}"
if [[ -z "${DESHMAP_LOCK_HELD:-}" ]]; then
  exec 9>"$DESHMAP_EXPORT_DIR/.refresh.lock"
  flock -w 7200 9 || { echo "gz/run.sh: another refresh held the lock for two hours" >&2; exit 1; }
  export DESHMAP_LOCK_HELD=1
fi
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dm() { docker exec -i -e PGOPTIONS="-c client_min_messages=notice" deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d deshmap "$@"; }
step() { printf '\n[%s] %s\n' "$(TZ=Asia/Dhaka date +%H:%M:%S)" "$*"; }
T0=$SECONDS

if [[ "${1:-}" != --skip-export ]]; then
  step "export from the warehouse (read-only)"
  "$HERE/export.sh"
fi
IN="$DESHMAP_EXPORT_DIR/gz/current"
for f in open_geodata_snapshot osm_feature lged_edu banbeis dghs dghs_loc nsdi; do
  [[ -s "$IN/$f.csv.gz" ]] || { echo "gz/run.sh: missing $IN/$f.csv.gz" >&2; exit 1; }
done
[[ "$(dm -At -c "select to_regprocedure('etl.site_phrase(text)') is not null and to_regprocedure('etl.inst_core(text,boolean)') is not null")" == t ]] \
  || { echo "gz/run.sh: etl.site_phrase / etl.inst_core are not installed (run etl/build/build.sh first)" >&2; exit 1; }

step "the legacy Bangla decoder's tests"
python3 -I -B "$HERE/bijoy_test.py" 2>&1 | tail -1

step "load gz_next"
dm -f - < "$HERE/load.sql"
dm -f - < "$HERE/kind_rules.sql"
dm -f - < "$HERE/test_kind_rules.sql"
cp_in() { dm -c "\\copy gz_next.$1 from stdin with (format csv, header)"; }
zcat "$IN/open_geodata_snapshot.csv.gz" | cp_in raw_snapshot
zcat "$IN/osm_feature.csv.gz" | cp_in raw_osm
zcat "$IN/lged_edu.csv.gz" | python3 -I -B "$HERE/bijoy.py" sch_b_addr | cp_in raw_lged_edu
zcat "$IN/banbeis.csv.gz" | cp_in raw_banbeis
zcat "$IN/dghs.csv.gz" | cp_in raw_dghs
zcat "$IN/dghs_loc.csv.gz" | cp_in raw_dghs_loc
zcat "$IN/nsdi.csv.gz" | cp_in raw_nsdi
tsv_in() { dm -c "\\copy gz_next.$1 from stdin with (format csv, header, delimiter E'\\t')"; }
tsv_in compound_named < "$HERE/compound_named.tsv"
tsv_in compound_review < "$HERE/compound_review.tsv"

step "build gz_next.source and gz_next.feature"
dm -f - < "$HERE/build_feature.sql"

step "build gz_next.compound (government compounds, method 10)"
dm -f - < "$HERE/build_compound.sql"

step "check"
if [[ "${GZ_FORCE:-0}" == 1 ]]; then
  { echo "set gz.force = on;"; cat "$HERE/check.sql"; } | dm -f -
else
  dm -f - < "$HERE/check.sql"
fi

step "swap in"
dm -f - < "$HERE/swap.sql"
step "done in $((SECONDS - T0)) s (export $(readlink "$IN"))"
