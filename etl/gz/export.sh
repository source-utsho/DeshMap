#!/usr/bin/env bash
# Copies the gazetteer's sources out of the warehouse into $DESHMAP_EXPORT_DIR/gz/<date>/ (docs/LOCATE.md
# "The gazetteer"). One COPY at a time, named columns, at most a cheap filter, no joins (docs/DATA.md §1).
# Each file is written to a temporary name and renamed only when the copy succeeded; sha256 and row
# counts go into manifest.tsv beside the files, and `current` points at the last complete export.
#
# What is copied (the warehouse collects them: W1 open map datasets and the older name lists):
#   osm_feature                  OpenStreetMap civic points and compounds, bridges, named waterways,
#                                villages (ODbL). Not copied: kind_group structure (chimneys, kilns,
#                                tanks), highway_ref (RHD roads: method 6 builds gz.road_ref from them),
#                                water points, toilets.
#   hdx_lged_education_facility  LGED's 2005 school survey (licence unclear: loaded, matched and
#                                measured, its coordinates not shown until the owner rules). The
#                                shape point (lon, lat) is kept; the X_LOC/Y_LOC attributes are not.
#   banbeis_institution          BANBEIS schools, colleges and madrasas: names and thana, no position.
#   dghs_facility_registry       DGHS facilities that are not private: names (en, bn), upazila and
#                                union, no position. Its e-mail column is not copied.
#   open_geodata_snapshot        each source file's sha256, date and licence as the warehouse recorded it.
#   nsdi_point                   Survey of Bangladesh's named points (NSDI geoportal, W7: schools,
#                                madrasas, colleges, clinics, hospitals, markets, union parishads,
#                                offices). No reuse licence stated: site-only, never in the bulk file.
#                                Not copied: remarks (market days and road widths, nothing a page
#                                needs), the grid easting / northing, sheet ids, and every row whose
#                                name is an election office (CLAUDE.md: nothing election-related).
#   dghs_facility_location       DGHS's coordinates of its facilities (W4, card K2d; owner 24 Dec 2026:
#                                read access given): a third list for health, site-only. Only rows
#                                whose profile gives a point (coord_status 'given') inside Bangladesh;
#                                build_feature.sql keeps those of public facilities (the registry
#                                export above). Copied: facility_id, code, coord_status, lat, lon, the
#                                coordinate as typed (coord_text, for its decimals), shared_point,
#                                point_facilities, in_own_district, in_own_upazila, the profile's
#                                update date and the fetch date. Not copied: name, division, district,
#                                upazila (the registry has them), swapped_fits, point_district and
#                                point_upazila (DeshMap places points on its own outlines), http_status,
#                                page_sha256, raw_store_path, lake_file, listed_now, parser, load_id.
#                                The table holds no phones, e-mails, staff names or patient data.
# Not copied: hdx_lged_settlement and hdx_lged_river (no names, so they cannot narrow anything by
# name), dghs_hsm_facility (private clinics' registrations).
set -euo pipefail

: "${DESHMAP_EXPORT_DIR:?DESHMAP_EXPORT_DIR is not set (source the settings file first)}"
STAMP="$(TZ=Asia/Dhaka date +%Y%m%d-%H%M)"
ROOT="$DESHMAP_EXPORT_DIR/gz"
OUT="$ROOT/$STAMP"
mkdir -p "$OUT"

WH_OPTS="-c default_transaction_read_only=on -c statement_timeout=30min -c lock_timeout=15s"
TRIES="${GZ_EXPORT_TRIES:-4}"
PAUSE="${GZ_EXPORT_PAUSE:-120}"

export_one() {
  local name="$1" query="$2" try rows
  for try in $(seq 1 "$TRIES"); do
    if docker exec -e PGOPTIONS="$WH_OPTS" deshloop-collections-pg16 \
         psql -X -q -v ON_ERROR_STOP=1 -U planning_reader -d deshloop_source \
         -c "COPY ($query) TO STDOUT WITH (FORMAT csv, HEADER)" | gzip -4 > "$OUT/$name.csv.gz.part"; then
      mv "$OUT/$name.csv.gz.part" "$OUT/$name.csv.gz"
      rows=$(($(zcat "$OUT/$name.csv.gz" | python3 -I -c 'import csv,sys; csv.field_size_limit(1<<30); print(sum(1 for _ in csv.reader(sys.stdin)))') - 1))
      printf '%s\t%s\t%s\n' "$name" "$rows" "$(sha256sum "$OUT/$name.csv.gz" | cut -d' ' -f1)" >> "$OUT/manifest.tsv"
      printf '  %-28s %8s rows\n' "$name" "$rows"
      return 0
    fi
    rm -f "$OUT/$name.csv.gz.part"
    echo "  $name: export failed (try $try of $TRIES)" >&2
    [ "$try" -lt "$TRIES" ] && sleep "$PAUSE"
  done
  echo "  $name: giving up; the previous export is left in place" >&2
  return 1
}

: > "$OUT/manifest.tsv"

export_one open_geodata_snapshot "select snapshot_id, source_id, file_name, url, sha256, source_date, collected_at, licence_id, licence_title, licence_url, attribution, licence_note, rows_total from open_geodata_snapshot"

export_one osm_feature "select osm_type, osm_id, kind, kind_group, name, name_bn, name_en, tags->>'alt_name' as alt_name, tags->>'official_name' as official_name, tags->>'old_name' as old_name, tags->>'short_name' as short_name, tags->>'addr:union' as addr_union, tags->>'addr:ward' as addr_ward, tags->>'addr:city' as addr_city, tags->>'addr:district' as addr_district, source_tag, tags->>'source:name' as source_name, amenity, building, religion, healthcare, office, place, bridge, waterway, tags->>'isced:level' as isced_level, osm_timestamp, geom_type, geom::text as geom, lon, lat, snapshot_id from osm_feature where kind_group not in ('structure', 'road') and (kind_group <> 'water' or kind in ('waterway=river', 'waterway=canal', 'waterway=stream'))"

export_one lged_edu "select row_no, gps_id, mark, sch_type, sch_name, sch_b_addr, vill_name, post, upz_code, upz_name, dist_name, sch_code, survey_date, lon, lat, snapshot_id from hdx_lged_education_facility where lon is not null and lat is not null"

export_one banbeis "select eiin, survey_year, name, institute_type, education_level, division, district, thana, management from banbeis_institution"

export_one dghs "select facility_id, code, name, name_bn, facility_type, division, district, city_corporation, upazila, paurasava, union_name from dghs_facility_registry where is_private is not true"

# (a box around Bangladesh: the warehouse marks points outside as out_of_bangladesh already, so this
# only guards a change there; build_feature.sql flags anything outside the district outlines)
export_one dghs_loc "select facility_id, code, coord_status, lat, lon, coord_text, shared_point, point_facilities, in_own_district, in_own_upazila, left(updated_text, 10) as updated_date, fetched_at::date as fetched_date from dghs_facility_location where coord_status = 'given' and lat between 20.5 and 26.7 and lon between 88.0 and 92.7"

# (the filter is the election rule, on the type and the name: election / electoral, nirbachon /
# nirvachan, নির্বাচন, ইলেকশন, voter / ভোটার, polling centre / ভোটকেন্দ্র, and the layer's own spellings
# "Election Ofice", "Elction"; never a bare "elect", which would drop electricity offices. The same
# pattern is gz_next.nsdi_election in kind_rules.sql, with cases in test_kind_rules.sql: keep them equal)
export_one nsdi "select layer, objectid, f_type, f_name, name_is_generic, lon, lat, source_portal_id, source_version, source_sha256, source_fetched_at::date as source_date, licence from nsdi_point where lon is not null and lat is not null and concat_ws(' ', f_type, f_name) !~* '(electi?on|electoral|elction|nirbac|nirbach|nirvach|নির্বাচ|ইলেকশন|ভোটার|ভোট\s*কেন্দ্র|polling\s*(centre|center|station)|\mvoters?\M)'"

ln -sfn "$STAMP" "$ROOT/current.tmp" && mv -T "$ROOT/current.tmp" "$ROOT/current"
TZ=Asia/Dhaka date '+%F %T %z' > "$OUT/exported_at"
echo "gz export: $OUT"
