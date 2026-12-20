#!/usr/bin/env bash
# DeshMap nightly backup of what cannot be rebuilt: the whole app schema (accounts, contributions,
# photos' records, moderation log, follows, location gates, AI text, …) and the uploaded photo files.
# The pub schema is rebuilt from the warehouse every night and is left out on purpose.
# Steps: dump -> check every app table is in it -> encrypt with age -> decrypt + full readback ->
# photo archive -> decrypt + count -> manifest.json -> delete nights older than 14 days.
# A run builds in .partial-<day> and only a run that passed every check is renamed to <day>, so a
# dated folder is always a good backup (src/lib/backup/status.ts reads the newest one for /admin).
# Any failure exits 1 (the unit then shows as failed) and leaves no dated folder for that night.
# Offsite copy only when DESHMAP_BACKUP_REMOTE (an rclone remote path) is set in the settings file.
# Restore: docs/ARCHITECTURE.md "Backups and restore" (deploy/restore-drill.sh rehearses it).
set -uo pipefail
S=$HOME/services/deshmap
set -a; . "${DESHMAP_ENV:-$S/deshmap.env}"; set +a
CT=deshmap-pg
KEY=${DESHMAP_BACKUP_KEY_FILE:?set DESHMAP_BACKUP_KEY_FILE to an age identity file}
FILES=${DESHMAP_DATA_DIR:-$S/data}/uploads
STAGE=${DESHMAP_BACKUP_DIR:-$HOME/backups/deshmap}
LOG=${DESHMAP_BACKUP_LOG:-$HOME/backups/logs/deshmap-backup.log}
# The privacy page promises backups are kept 14 days (src/lib/legal/facts.ts reads this line).
KEEP_DAYS=14
STAMP=$(date +%Y-%m-%d)
OUT=$STAGE/$STAMP
WORK=$STAGE/.partial-$STAMP
mkdir -p "$STAGE" "$(dirname "$LOG")" || { echo "cannot make $STAGE" >&2; exit 1; }
log() { printf '%s %s\n' "$(date -Is)" "$*" | tee -a "$LOG"; }
OWN=
fail() { log "FAILED: $*"; [ -z "$OWN" ] || rm -rf "$WORK"; exit 1; }
# Read-only: the backup never changes the database it copies.
psql_ro() { docker exec -e "PGOPTIONS=-c default_transaction_read_only=on" "$CT" psql -X -w -U deshmap -d deshmap -Atq "$@"; }

exec 8>"$STAGE/.lock"
flock -n 8 || fail "another backup is running"
if [ -f "$OUT/manifest.json" ]; then log "backup of $STAMP already done"; exit 0; fi
[ ! -e "$OUT" ] || fail "$OUT exists without a manifest: look at it, then move it away"
RECIPIENT=$(age-keygen -y "$KEY" 2>/dev/null) || fail "cannot read the backup key"
[ -n "$RECIPIENT" ] || fail "empty backup key recipient"
[ -d "$FILES" ] || fail "the uploads folder $FILES is missing"
log "=== deshmap backup start"
docker exec "$CT" pg_isready -U deshmap >/dev/null 2>&1 || fail "$CT not accepting connections"
rm -rf "$STAGE"/.partial-* || fail "cannot clear an earlier partial run"
mkdir -m 700 "$WORK" || fail "cannot make $WORK"
OWN=1

# --- the app schema
f=$WORK/deshmap-app-$STAMP.dump
docker exec -e "PGOPTIONS=-c default_transaction_read_only=on" "$CT" \
  pg_dump -w -U deshmap -d deshmap -n app -Fc > "$f" 2>>"$LOG" || fail "pg_dump failed"
[ -s "$f" ] || fail "the dump is empty"
live_tables=$(psql_ro -c "select tablename from pg_tables where schemaname = 'app' order by 1") || fail "cannot list the app tables"
[ -n "$live_tables" ] || fail "the app schema has no tables"
toc=$(docker exec -i "$CT" pg_restore -l < "$f" 2>>"$LOG") || fail "cannot read the dump's table of contents"
for t in $live_tables; do
  grep -qE "TABLE DATA app $t " <<<"$toc" || fail "the dump has no data for app.$t"
done
# Rows per table, counted from the dump itself (COPY text has one line per row), so the numbers
# are those of the dump's own snapshot; the restore drill compares a restore with them.
counts=$(docker exec -i "$CT" pg_restore --data-only -f - < "$f" 2>>"$LOG" \
  | awk '/^COPY app\./ { t = substr($2, 5); n = 0; inb = 1; next }
         inb && /^\\\.$/ { print t, n; inb = 0; next }
         inb { n++ }') || fail "cannot count the dump's rows"
migrations=$(awk '$1 == "schema_migration" { print $2 }' <<<"$counts")
[ "${migrations:-0}" -gt 0 ] || fail "the dump has no app.schema_migration rows: it is not a whole app schema"
rows=$(awk '{ s += $2 } END { print s + 0 }' <<<"$counts")
age -r "$RECIPIENT" -o "$f.age" "$f" || fail "age encrypt failed"
age -d -i "$KEY" "$f.age" | docker exec -i "$CT" pg_restore -f /dev/null >/dev/null 2>&1 || fail "decrypt + readback failed"
rm -f "$f"
log "  app schema: $(wc -l <<<"$counts") tables, $rows rows, encrypted, decrypt + full readback OK"

# --- the photo files
list=$WORK/.files
( cd "$FILES" && find . -type f -printf '%P\0' ) > "$list" || fail "cannot list $FILES"
listed=$(tr -cd '\0' < "$list" | wc -c)
empty=$(find "$FILES" -type f -empty | wc -l)
bytes=$(find "$FILES" -type f -printf '%s\n' | awk '{ s += $1 } END { print s + 0 }')
t=$WORK/deshmap-uploads-$STAMP.tar.gz.age
# A photo taken down between the listing and the archive is no error: the archive's own count is kept.
tar -C "$FILES" --null -T "$list" --ignore-failed-read -czf - 2>>"$LOG" | age -r "$RECIPIENT" -o "$t" || fail "uploads archive failed"
rm -f "$list"
[ -s "$t" ] || fail "the uploads archive is empty"
age -d -i "$KEY" "$t" | tar -tzf - > "$WORK/.listing" || fail "uploads archive readback failed"
archived=$(grep -vc '/$' "$WORK/.listing")
rm -f "$WORK/.listing"
[ "$listed" -eq 0 ] || [ "$archived" -gt 0 ] || fail "$listed photo file(s) on disk but none in the archive"
[ "$archived" -eq "$listed" ] || log "  note: $listed file(s) listed, $archived archived (some went while it ran)"
[ "$empty" -eq 0 ] || log "  note: $empty photo file(s) on disk are 0 bytes"
log "  uploads: $archived file(s), $bytes bytes, archive readback OK"

# --- what this backup holds, then the checksums; manifest.json marks a finished backup
{
  printf '{\n  "version": 1,\n  "stamp": "%s",\n  "finished_at": "%s",\n' "$STAMP" "$(date -Is)"
  printf '  "app": { "rows": %s, "tables": {' "$rows"
  awk 'BEGIN { s = "" } { printf "%s\"%s\": %s", s, $1, $2; s = ", " }' <<<"$counts"
  printf '} },\n  "uploads": { "files": %s, "bytes": %s },\n' "$archived" "$bytes"
  printf '  "sizes": { "%s": %s, "%s": %s }\n}\n' "$(basename "$f.age")" "$(stat -c %s "$f.age")" "$(basename "$t")" "$(stat -c %s "$t")"
} > "$WORK/manifest.json" || fail "could not write manifest.json"
( cd "$WORK" && sha256sum -- *.age manifest.json > SHA256SUMS ) || fail "could not write SHA256SUMS"
chmod 600 "$WORK"/* || fail "cannot restrict the backup files"
if [ -n "${DESHMAP_BACKUP_REMOTE:-}" ]; then
  rclone copy "$WORK/" "$DESHMAP_BACKUP_REMOTE/$STAMP/" --immutable --checksum >>"$LOG" 2>&1 || fail "offsite copy failed"
  rclone check "$WORK/" "$DESHMAP_BACKUP_REMOTE/$STAMP/" --one-way >>"$LOG" 2>&1 || fail "offsite check found differences"
  log "  offsite copy matches by content"
fi
mv -T "$WORK" "$OUT" || fail "cannot move the finished backup to $OUT"

# Delete the nights older than KEEP_DAYS, by the folder's date (not its mtime). Only a run that just
# made a good backup gets here, so the folder is never left without one.
cutoff=$(date -d "$KEEP_DAYS days ago" +%Y-%m-%d) || fail "cannot work out the retention date"
find "$STAGE" -mindepth 1 -maxdepth 1 -type d -name '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' -printf '%f\n' | sort \
  | while read -r old; do [[ $old < $cutoff ]] || break; rm -rf "${STAGE:?}/$old"; log "  removed $old (kept $KEEP_DAYS days)"; done
log "=== done"
