#!/usr/bin/env bash
# Rehearses a restore of a DeshMap backup (deploy/backup.sh) without touching the live site: the
# dump goes into a NEW scratch database (deshmap_drill_<time>) and the photos into a NEW scratch
# folder; both are dropped at the end (KEEP=1 keeps them for a look). The live database is only
# read (row counts, read-only) and the live upload folder only listed.
#   deploy/restore-drill.sh [backup folder]   (default: the newest finished one)
# Exit 0 = the restore holds every app table with exactly the rows the backup recorded (manifest.json)
# and every photo file. Differences from live now are listed, not failed: live keeps changing.
# The real restore: docs/ARCHITECTURE.md "Backups and restore".
set -uo pipefail
S=$HOME/services/deshmap
set -a; . "${DESHMAP_ENV:-$S/deshmap.env}"; set +a
CT=deshmap-pg
KEY=${DESHMAP_BACKUP_KEY_FILE:?set DESHMAP_BACKUP_KEY_FILE to an age identity file}
FILES=${DESHMAP_DATA_DIR:-$S/data}/uploads
STAGE=${DESHMAP_BACKUP_DIR:-$HOME/backups/deshmap}
DB=deshmap_drill_$(date +%Y%m%d%H%M%S)
DIR=$(mktemp -d "${TMPDIR:-/tmp}/deshmap-drill.XXXXXX") || exit 1
chmod 700 "$DIR"
die() { echo "DRILL FAILED: $*"; exit 1; }
cleanup() {
  if [ "${KEEP:-}" = 1 ]; then echo "kept: database $DB, folder $DIR"; return; fi
  docker exec "$CT" dropdb -U deshmap --if-exists "$DB" >/dev/null 2>&1
  rm -rf "$DIR"
}
trap cleanup EXIT
case $DB in deshmap_drill_[0-9]*) ;; *) die "refusing database name $DB" ;; esac
case $DIR in "$FILES"|"$FILES"/*) die "refusing to extract into the live upload folder" ;; esac
counts_sql="select string_agg(format('select %L as t, count(*) as n from app.%I', tablename, tablename), ' union all ' order by tablename)
  from pg_tables where schemaname = 'app' \\gexec"
counts() { docker exec -i -e "PGOPTIONS=${2:-}" "$CT" psql -X -w -U deshmap -d "$1" -At -F ' ' <<<"$counts_sql"; }

BK=${1:-$(find "$STAGE" -mindepth 2 -maxdepth 2 -name manifest.json -path '*/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]/*' -printf '%h\n' | sort | tail -1)}
[ -n "$BK" ] && [ -d "$BK" ] || die "no finished backup in $STAGE"
echo "backup:   $BK"
( cd "$BK" && sha256sum --quiet -c SHA256SUMS ) || die "the checksums do not match"
dump=$(ls "$BK"/deshmap-app-*.dump.age) && tarball=$(ls "$BK"/deshmap-uploads-*.tar.gz.age) || die "backup files missing"
manifest=$BK/manifest.json
[ -f "$manifest" ] || echo "note: no manifest.json (a backup from before 20 Dec 2026): compared with live only"

docker exec "$CT" createdb -U deshmap "$DB" || die "cannot create $DB"
echo "database: $DB (scratch)"
started=$(date +%s.%N)
age -d -i "$KEY" "$dump" | docker exec -i "$CT" pg_restore -U deshmap -d "$DB" --exit-on-error --single-transaction \
  || die "pg_restore into $DB failed"
age -d -i "$KEY" "$tarball" | tar -xzf - -C "$DIR" || die "the photo archive did not extract"
took=$(awk -v a="$started" -v b="$(date +%s.%N)" 'BEGIN { printf "%.1f", b - a }')
echo "folder:   $DIR (scratch)  restore took ${took}s"

restored=$(counts "$DB") || die "cannot count the restored rows"
live=$(counts deshmap "-c default_transaction_read_only=on") || die "cannot count the live rows"
recorded=$( [ -f "$manifest" ] && jq -r '.app.tables | to_entries[] | "\(.key) \(.value)"' "$manifest" )
bad=0
printf '\n%-20s %9s %9s %9s\n' table backup restored live
for t in $( (echo "$restored"; echo "$live"; echo "$recorded") | awk 'NF { print $1 }' | sort -u); do
  r=$(awk -v t="$t" '$1 == t { print $2 }' <<<"$restored")
  l=$(awk -v t="$t" '$1 == t { print $2 }' <<<"$live")
  m=$(awk -v t="$t" '$1 == t { print $2 }' <<<"$recorded")
  flag=
  if [ -z "$r" ] && [ -n "$m" ]; then flag="MISSING from the restore"; bad=1
  elif [ -z "$r" ]; then flag="(not in this backup: made in live since)"
  elif [ -n "$recorded" ] && [ "$r" != "$m" ]; then flag="DIFFERS from the backup"; bad=1
  elif [ "$r" != "${l:-}" ]; then flag="(live changed since)"; fi
  printf '%-20s %9s %9s %9s  %s\n' "$t" "${m:--}" "${r:--}" "${l:--}" "$flag"
done

rf=$(find "$DIR" -type f | wc -l)
re=$(find "$DIR" -type f -empty | wc -l)
lf=$(find "$FILES" -type f | wc -l)
mf=$( [ -f "$manifest" ] && jq -r '.uploads.files' "$manifest" )
printf '\n%-20s %9s %9s %9s\n' "photo files" "${mf:--}" "$rf" "$lf"
[ -z "$mf" ] || [ "$rf" = "$mf" ] || { echo "photo files DIFFER from the backup"; bad=1; }
[ "$re" -eq 0 ] || echo "note: $re restored photo file(s) are 0 bytes"
# Photos still shown or waiting must have their files (both sizes) in the restore.
need=$(docker exec "$CT" psql -X -w -U deshmap -d "$DB" -At -c "select m.stored_name from app.media m
  join app.contribution c using (contribution_id) where m.removed_at is null and c.status in ('pending', 'approved')")
lost=0
for n in $need; do [ -s "$DIR/$n.webp" ] && [ -s "$DIR/$n.t.webp" ] || lost=$((lost + 1)); done
echo "photos shown or waiting: $(wc -w <<<"$need"), without their files in the restore: $lost"
[ "$lost" -eq 0 ] || bad=1
[ "$bad" -eq 0 ] || die "see above"
echo
echo "DRILL OK"
