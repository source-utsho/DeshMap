#!/usr/bin/env bash
# Copies the small place sources out of the warehouse into $DESHMAP_EXPORT_DIR/places/.
# One COPY at a time, named columns, no joins (docs/DATA.md §1). Each file is written to a
# temporary name and renamed only when the copy succeeded, so a failed export never replaces a good one.
set -euo pipefail

: "${DESHMAP_EXPORT_DIR:?DESHMAP_EXPORT_DIR is not set (source the settings file first)}"
OUT="$DESHMAP_EXPORT_DIR/places"
mkdir -p "$OUT"

# The warehouse rebuilds some tables between 04:00 and 06:00 Asia/Dhaka; a short lock_timeout makes
# us fail fast instead of queueing behind it, and the caller retries a few times with a pause.
WH_OPTS="-c default_transaction_read_only=on -c statement_timeout=30min -c lock_timeout=15s"
TRIES="${PLACES_EXPORT_TRIES:-4}"
PAUSE="${PLACES_EXPORT_PAUSE:-120}"

export_one() {
  local name="$1" query="$2" try
  for try in $(seq 1 "$TRIES"); do
    if docker exec -e PGOPTIONS="$WH_OPTS" deshloop-collections-pg16 \
         psql -X -q -v ON_ERROR_STOP=1 -U planning_reader -d deshloop_source \
         -c "COPY ($query) TO STDOUT WITH (FORMAT csv, HEADER)" | gzip -4 > "$OUT/$name.csv.gz.part"; then
      mv "$OUT/$name.csv.gz.part" "$OUT/$name.csv.gz"
      printf '  %-22s %8s rows\n' "$name" "$(($(zcat "$OUT/$name.csv.gz" | wc -l) - 1))"
      return 0
    fi
    rm -f "$OUT/$name.csv.gz.part"
    echo "  $name: export failed (try $try of $TRIES)" >&2
    [ "$try" -lt "$TRIES" ] && sleep "$PAUSE"
  done
  echo "  $name: giving up; the previous export (if any) is left in place" >&2
  return 1
}

export_one area "select area_id, tier, parent_id, pcode, pcode_source, pcode_conf, name_bn, name_en, population, status, status_note, successor_id, status_since from legacy_deshloop.area"

export_one area_alias "select alias_norm, tier, area_id, source from legacy_deshloop.area_alias"

# COD-AB v03 has the centre points; COD-PS 2020 is the only edition with union (ADM4) P-codes.
export_one hdx_admin_unit "select edition, adm_level, pcode, name, parent_pcode, area_sqkm, valid_on, (record->>'center_lat')::float8 as center_lat, (record->>'center_lon')::float8 as center_lon from hdx_admin_unit"

export_one hdx_admin_population "select adm_level, pcode, name, parent_pcode, year, female, male, total from hdx_admin_population"

# geoBoundaries outlines; only ADM4 (unions) is used, the coarser levels come from COD-AB.
export_one hdx_boundary_shape "select adm_level, shape_name, shape_id, geometry_type, geometry::text as geometry from hdx_boundary_shape where adm_level = 4"

export_one lged_road_segments "select id, district, upazila, road_name, road_type, len_km, lgedcode, road_code, geom::text as geom from lged_road_segments"

# Only the roads some record is actually placed on are promoted to pub.road.
export_one work_location_road "select distinct road_code from work_location where road_in_map"

date -u +%Y-%m-%dT%H:%M:%SZ > "$OUT/exported_at"
