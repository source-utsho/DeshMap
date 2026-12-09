#!/usr/bin/env bash
# DeshMap nightly backup of what cannot be rebuilt: the app schema (accounts, follows, reports, pins,
# moderation log, AI text) and the uploaded photos. The pub schema is rebuilt from the warehouse every
# night and is left out on purpose.
# Steps: dump -> full readback -> encrypt with age -> decrypt + readback -> keep 14 days locally.
# Offsite copy only when DESHMAP_BACKUP_REMOTE (an rclone remote path) is set in the settings file.
set -uo pipefail
S=$HOME/services/deshmap
set -a; . "$S/deshmap.env"; set +a
CT=deshmap-pg
KEY=${DESHMAP_BACKUP_KEY_FILE:?set DESHMAP_BACKUP_KEY_FILE to an age identity file}
FILES=${DESHMAP_DATA_DIR:-$S/data}/uploads
STAGE=${DESHMAP_BACKUP_DIR:-$HOME/backups/deshmap}
LOG=${DESHMAP_BACKUP_LOG:-$HOME/backups/logs/deshmap-backup.log}
STAMP=$(date +%Y-%m-%d)
OUT=$STAGE/$STAMP
mkdir -p "$STAGE" "$(dirname "$LOG")"
log() { printf '%s %s\n' "$(date -Is)" "$*" | tee -a "$LOG"; }
fail() { log "FAILED: $*"; exit 1; }
RECIPIENT=$(age-keygen -y "$KEY" 2>/dev/null) || fail "cannot read the backup key"
[ -n "$RECIPIENT" ] || fail "empty backup key recipient"
[ ! -e "$OUT" ] || fail "$OUT already exists"
log "=== deshmap backup start"
docker exec "$CT" pg_isready -U deshmap >/dev/null 2>&1 || fail "$CT not accepting connections"
mkdir -p "$OUT"; chmod 700 "$OUT"
f=$OUT/deshmap-app-$STAMP.dump
docker exec -e "PGOPTIONS=-c default_transaction_read_only=on" "$CT" \
  pg_dump -w -U deshmap -d deshmap -n app -Fc > "$f" 2>>"$LOG" || fail "pg_dump failed"
docker exec -i "$CT" pg_restore -f /dev/null < "$f" >/dev/null 2>&1 || fail "readback of the dump failed"
age -r "$RECIPIENT" -o "$f.age" "$f" || fail "age encrypt failed"
age -d -i "$KEY" "$f.age" | docker exec -i "$CT" pg_restore -f /dev/null >/dev/null 2>&1 || fail "decrypt + readback failed"
rm -f "$f"
log "  app schema: encrypted, decrypt + full readback OK"
t=$OUT/deshmap-uploads-$STAMP.tar.gz.age
tar -C "$FILES" -czf - . | age -r "$RECIPIENT" -o "$t" || fail "uploads archive failed"
age -d -i "$KEY" "$t" | tar -tzf - >/dev/null || fail "uploads archive readback failed"
log "  uploads: $(find "$FILES" -type f | wc -l) file(s), archive readback OK"
( cd "$OUT" && sha256sum *.age > SHA256SUMS ) || fail "could not write SHA256SUMS"
if [ -n "${DESHMAP_BACKUP_REMOTE:-}" ]; then
  rclone copy "$OUT/" "$DESHMAP_BACKUP_REMOTE/$STAMP/" --immutable --checksum >>"$LOG" 2>&1 || fail "offsite copy failed"
  rclone check "$OUT/" "$DESHMAP_BACKUP_REMOTE/$STAMP/" --one-way >>"$LOG" 2>&1 || fail "offsite check found differences"
  log "  offsite copy matches by content"
fi
find "$STAGE" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' -mtime +14 -exec rm -rf {} + 2>/dev/null
log "=== done"
