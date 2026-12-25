#!/usr/bin/env bash
# Tests the copy of the researched footprints (card RF1) in a throwaway database: the export names
# its columns one by one and they are the load's columns, the free text is left out, and the load
# (refresh.sh's own load_object, run on made-up files) takes a good file and refuses a bad batch, a
# held row, a point outside the country box or without a position, a km mark that is not a number,
# a duplicate row id, an unknown class or list, and free text in a code column. Every row is
# invented. Never touches deshmap and needs no settings file.
#
#   etl/load/researched_footprint.test.sh [deshmap_test_<name>]   # default deshmap_test_rf_load
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ETL="$(cd "$HERE/.." && pwd)"
DB="${1:-deshmap_test_rf_load}"
[[ "$DB" =~ ^deshmap_test_[a-z0-9_]+$ ]] || { echo "the test database must be deshmap_test_<name>" >&2; exit 2; }
S="$(mktemp -d)"
adm() { docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -U deshmap -d postgres "$@"; }
adm -c "drop database if exists $DB" -c "create database $DB" >/dev/null
trap 'adm -c "drop database if exists $DB" >/dev/null 2>&1 || true; rm -rf "$S"' EXIT

# refresh.sh's own pieces, pointed at the throwaway database
printf 'DESHMAP_EXPORT_DIR=%s\nDESHMAP_PG_DB=%s\n' "$S/export" "$DB" > "$S/env"
DESHMAP_ENV="$S/env"
# shellcheck disable=SC1091
. "$ETL/lib/common.sh"
[[ "$DM_DB" == "$DB" ]] || { echo "refusing: the load would go to $DM_DB" >&2; exit 2; }
eval "$(awk '/^(ddl_part|csv_header|copy_in|load_object)\(\) \{.*\}$/ { print; next }
             /^(ddl_part|csv_header|copy_in|load_object)\(\)/ { on = 1 }
             on { print } on && /^\}/ { on = 0 }' "$ETL/refresh.sh")"
q() { dm_psql -At "$@"; }

bad=0; n=0
ok() { n=$((n + 1)); echo "ok   $1"; }
no() { n=$((n + 1)); bad=$((bad + 1)); echo "FAIL $1"; }

# --- the export -----------------------------------------------------------------------------
EXPORT="$ETL/export/researched_footprint.sql"
select_list="$(sed 's/--.*//' "$EXPORT" | tr '\n' ' ' | sed -E 's/^ *select +//I; s/ +from +public\.researched_footprint.*$//I')"
cols=()
IFS=',' read -ra items <<<"$select_list"
for it in "${items[@]}"; do
  it="$(sed -E 's/^ +| +$//g' <<<"$it")"
  if [[ "$it" =~ \ as\ ([a-z_0-9]+)$ ]]; then cols+=("${BASH_REMATCH[1]}"); else cols+=("$it"); fi
done
header="$(IFS=,; echo "${cols[*]}")"
if grep -Eiq 'select +\*|\.\*' <(sed 's/--.*//' "$EXPORT"); then no "export selects *"; else ok "export names its columns"; fi
if grep -Eq '^where not held$' "$EXPORT"; then ok "export leaves held rows out"; else no "export has no 'where not held'"; fi
left_out=" tie_quote label audit_note quote_address held_reason licence_note earlier_tender_or_package
  pt_upazila_name pt_union_name near_nsdi_name near_dghs_name near_osm_name near_overture_name
  near_sitelist_name near_admin_centre_what source_url "
leaked=""
left_out=" $(tr -s ' \n' ' ' <<<"$left_out") "
for c in "${cols[@]}"; do [[ "$left_out" == *" $c "* ]] && leaked+=" $c"; done
[[ -z "$leaked" ]] && ok "no free-text column in the export (${#cols[@]} columns)" || no "free text copied:$leaked"

dm_psql -c "create schema src_next"
ddl_part researched_footprint before src_next | dm_psql -f -
table_cols="$(q -c "select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns
                    where table_schema = 'src_next' and table_name = 'researched_footprint'")"
[[ "$table_cols" == "$header" ]] && ok "export columns = load columns, in order" \
  || no "export and load columns differ: export $header / load $table_cols"

# --- made-up rows -----------------------------------------------------------------------------
declare -A BASE=(
  [batch]=t1 [work_id]=999000000000001 [record_id]=t:999001 [record_tie_basis]=tender_in_url
  [tender_id]=999001 [package_no]=W-99 [tender_ids_all]=999001 [package_nos_all]=W-99 [class]=point
  [footprint_class]=printed_point [reader_kind]=point [lon]=90.50000 [lat]=23.50000 [stated_as]=printed
  [printed_decimals]=5 [list_name]=document [source_type]=document [source_host]=www.example.org
  [quote_withheld]=f [reader_confidence]=high [audit_quote]=found [audit_ties]=yes [audit_position]=ok
  [audit_inside]=yes [audit_usable]=t [held]=f [retender]=f [coarse_kind]=school [pt_upazila_id]=U-999
  [pt_union_id]=UN-9999 [work_upazila_ids]=U-999 [pt_in_work_upazila]=t [shared_point_n]=1
  [value_crore]=99.5 [best_precision_today]=5 [prepared_at]=2026-12-25T00:00:00Z [lon_num]=90.5
  [lat_num]=23.5 [in_latest_file]=t [first_loaded_at]=2026-12-25T00:00:00Z
  [loaded_at]=2026-12-25T00:00:00Z [source_file_sha256]=0000000000000000 [parser]=test-1
)
# row ID key=value… -> one CSV line in the export's column order; an empty value is NULL
row() {
  local -A r=(); local k v line="" sep="" c
  for k in "${!BASE[@]}"; do r[$k]="${BASE[$k]}"; done
  r[row_id]="$1"; shift
  for kv in "$@"; do k="${kv%%=*}"; v="${kv#*=}"; r[$k]="$v"; done
  for c in "${cols[@]}"; do
    v="${r[$c]:-}"
    if [[ -n "$v" ]]; then line+="$sep\"${v//\"/\"\"}\""; else line+="$sep"; fi
    sep=,
  done
  echo "$line"
}
nopos=(lon= lat= lon_num= lat_num= stated_as= printed_decimals= pt_upazila_id= pt_union_id=
       pt_in_work_upazila= shared_point_n=)
good_rows() {
  row 't1:999000000000001:R1[0]'
  row 't1:999000000000001:R2[0]' class=line_by_id footprint_class=rhd_stretch reader_kind=stretch \
    list_name=rhd_road_line list_id=R999 km_from=12.5 km_to=30 source_type=rhd_road_line source_host= \
    coarse_kind=road "${nopos[@]}"
  row 'pilot:999000000000002:R1[0]' batch=pilot work_id=999000000000002 class=outline_by_id \
    footprint_class=area reader_kind=area list_name=pub_place list_id=UN-9999 source_type=pub_place \
    audit_inside=n/a audit_usable=f "${nopos[@]}"
  row 't9:999000000000003:R1[1]' batch=t9 work_id=999000000000003 class=other footprint_class=other \
    reader_kind=line list_name=osm list_id='way 999999' source_type= source_host= audit_ties= \
    retender=t in_latest_file=f "${nopos[@]}"
  row 't2:999000000000004:R1[0]' batch=t2 work_id=999000000000004 class=point footprint_class=open_point \
    stated_as=list printed_decimals= list_name=gz_feature list_id=osm:n9999999 near_osm_m=12.5 \
    near_osm_id=n9999999 shared_point_n=3
}

# load ROWS… -> runs load_object on a file of these lines, its log in load.log; LOADED=1 when it
# loaded. Never call it as a condition (`if load`): set -e would be off inside, as for any function
# so called, and load_object would carry on past a failed step.
load() {
  local f="$S/export/next/researched_footprint.csv.gz"
  rm -rf "$S/export"; mkdir -p "$S/export/next/.meta"
  { echo "$header"; for l in "$@"; do echo "$l"; done; } | gzip -4 > "$f"
  echo "$#" > "$f.rows"
  dm_psql -c "drop schema if exists src_next cascade" -c "create schema src_next"
  local rc=0
  # in the background, as refresh.sh runs it: a subshell tested by `||` would ignore set -e
  ( load_object researched_footprint ) > "$S/load.log" 2>&1 &
  wait $! || rc=$?
  LOADED=0
  if [[ $rc == 0 && -f "$S/export/next/.meta/researched_footprint.ok" ]]; then LOADED=1; fi
}
mapfile -t GOOD < <(good_rows)

# --- a good file loads ------------------------------------------------------------------------
load "${GOOD[@]}"
if (( LOADED )); then
  got="$(q -c "select count(*), count(*) filter (where class = 'point'), count(*) filter (where km_from = '12.5'),
                      count(*) filter (where list_id = 'way 999999' and retender and not in_latest_file)
                 from src_next.researched_footprint")"
  [[ "$got" == "5|2|1|1" ]] && ok "a good file loads (5 rows: 2 points, a stretch, an outline, an other)" \
    || no "good file loaded wrong rows: $got"
  got="$(q -c "select (select count(*) from pg_constraint where conrelid = 'src_next.researched_footprint'::regclass and contype = 'p'),
                      (select count(*) from pg_indexes where schemaname = 'src_next' and tablename = 'researched_footprint' and indexdef like '%(record_id)%')")"
  [[ "$got" == "1|1" ]] && ok "primary key on row_id, index on record_id" || no "keys: $got"
else
  no "a good file was refused: $(grep -m1 -E 'ERROR|DIFFERS' "$S/load.log" || tail -n 3 "$S/load.log")"
fi

# --- bad files are refused, naming the check and the row id, never the position ---------------
refused() {  # refused LABEL EXPECTED_WORDS ROW
  local label="$1" words="$2" line="$3" id
  id="$(sed -E 's/^"([^"]*)".*/\1/' <<<"$line")"
  load "${GOOD[@]}" "$line"
  if (( LOADED )); then no "$label: loaded"; return; fi
  if ! grep -q -- "$words" "$S/load.log"; then no "$label: refused, but not by '$words': $(grep -m1 ERROR "$S/load.log")"; return; fi
  if [[ "$words" != duplicate* ]] && ! grep -qF -- "$id" "$S/load.log"; then no "$label: the message does not name $id"; return; fi
  if grep -Eq '9[0-9]\.[0-9]|2[0-9]\.[0-9]' <(grep ERROR "$S/load.log"); then no "$label: the message holds a position"; return; fi
  ok "$label: refused ($words)"
}
refused "unknown batch t10" "unknown batch" "$(row 't10:999000000000009:R1[0]' batch=t10)"
refused "unknown batch name" "unknown batch" "$(row 'tier3:999000000000009:R1[0]' batch=tier3)"
refused "a held row" "held row" "$(row 't1:999000000000009:R1[0]' held=t)"
refused "a point east of the box" "outside the country box" "$(row 't1:999000000000009:R1[0]' lon_num=95.25 lon=95.25)"
refused "a point south of the box" "outside the country box" "$(row 't1:999000000000009:R1[0]' lat_num=19.75 lat=19.75)"
refused "a line with a position off the box" "outside the country box" \
  "$(row 't1:999000000000009:R1[0]' class=line_by_id list_name=pub_road list_id=999999999 lon_num=80.5)"
refused "a point without a position" "point without a position" "$(row 't1:999000000000009:R1[0]' "${nopos[@]}")"
refused "half a position" "half a position" \
  "$(row 't1:999000000000009:R1[0]' class=outline_by_id list_name=pub_place list_id=U-999 lat_num=)"
refused "a km mark with a plus" "km mark not a number" \
  "$(row 't1:999000000000009:R1[0]' class=line_by_id list_name=rhd_road_line list_id=N9 km_from=12+500 km_to=14 "${nopos[@]}")"
refused "a km mark in words" "km mark not a number" \
  "$(row 't1:999000000000009:R1[0]' class=stretch_described list_name=document km_from=0 km_to='about 4' "${nopos[@]}")"
refused "a duplicate row id" "duplicate" "$(row 't1:999000000000001:R1[0]' audit_usable=f)"
refused "an unknown class" "unknown class" "$(row 't1:999000000000009:R1[0]' class=area)"
refused "an unknown list" "unknown list" "$(row 't1:999000000000009:R1[0]' list_name=private_list)"
refused "a sentence in a code column" "text in a code column" \
  "$(row 't1:999000000000009:R1[0]' audit_inside='inside, says the reader')"
refused "a long code" "text in a code column" \
  "$(row 't1:999000000000009:R1[0]' source_type=a_source_type_name_longer_than_24)"
refused "a host name with a space" "host name not a host name" "$(row 't1:999000000000009:R1[0]' source_host='www.example.org page')"

echo "researched_footprint.test.sh: $((n - bad)) of $n passed"
(( bad == 0 ))
