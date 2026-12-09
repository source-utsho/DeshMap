#!/bin/bash
# Puts the committed code of this checkout into ~/services/deshmap/app, builds it and restarts the
# services. Run from the repository:  deploy/deploy.sh [git-ref]   (default: HEAD)
# The log is ~/services/deshmap/deploy.log and ends with "DEPLOY OK".
set -uo pipefail
REF=${1:-HEAD}
REPO=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
S=$HOME/services/deshmap
U=$HOME/.config/systemd/user
export PATH=$S/node/bin:/usr/local/bin:/usr/bin:/bin
LOG=$S/deploy.log
{
  echo "start $(date -Is) ref $(git -C "$REPO" rev-parse --short "$REF")"
  # Settings a running site cannot do without (review round 1, 9 Dec 2026): the public address
  # (passkeys, the same-origin check, absolute share-preview images) and the backup's key (the
  # timer enabled below would fail every night). Checked before anything is changed.
  ( set -a; . "$S/deshmap.env"; set +a
    case "${DESHMAP_ORIGIN:-}" in https://?*) ;; *) echo "SETTINGS: DESHMAP_ORIGIN must be the site's https:// address"; exit 1 ;; esac
    [ -r "${DESHMAP_BACKUP_KEY_FILE:-/nonexistent}" ] && age-keygen -y "$DESHMAP_BACKUP_KEY_FILE" >/dev/null 2>&1 \
      || { echo "SETTINGS: DESHMAP_BACKUP_KEY_FILE must name a readable age key (deploy/install.sh makes one)"; exit 1; }
    # Said every deploy, not refused (where copies go is the owner's choice): without a remote every
    # backup, and the key that opens it, sits on this one disk (review round 2).
    [ -n "${DESHMAP_BACKUP_REMOTE:-}" ] \
      || echo "WARNING: DESHMAP_BACKUP_REMOTE is not set: backups stay on this server's own disk, beside the database and the key"
  ) || { echo "DEPLOY REFUSED"; exit 1; }
  mkdir -p "$S/app" "$U"
  # Remove files that no longer exist in the repository, keep installed packages and the build cache.
  find "$S/app" -mindepth 1 -maxdepth 1 ! -name node_modules ! -name .next -exec rm -rf {} +
  git -C "$REPO" archive "$REF" | tar -x -C "$S/app" || { echo "UNPACK FAILED"; exit 1; }
  git -C "$REPO" rev-parse "$REF" > "$S/app/REVISION"
  for u in "$S"/app/deploy/units/*; do sed "s#@HOME@#$HOME#g" "$u" > "$U/$(basename "$u")"; done
  systemctl --user daemon-reload
  cd "$S/app" || exit 1
  set -a; . ../deshmap.env; set +a
  pnpm install --frozen-lockfile && pnpm db:migrate && NODE_ENV=production pnpm build || { echo "BUILD FAILED"; exit 1; }
  systemctl --user enable --now deshmap-tiles deshmap-web deshmap-worker deshmap-refresh.timer deshmap-refresh-tenders.timer deshmap-backup.timer
  systemctl --user restart deshmap-tiles deshmap-web deshmap-worker
  sleep 5
  systemctl --user is-active deshmap-tiles deshmap-web deshmap-worker deshmap-refresh.timer deshmap-refresh-tenders.timer deshmap-backup.timer || { echo "A SERVICE IS NOT ACTIVE"; exit 1; }
  # The health answer includes a database round trip (src/app/api/health/route.ts).
  curl -fsS http://127.0.0.1:3220/api/health | grep -q '"db":true' || { echo "HEALTH CHECK FAILED"; exit 1; }
  echo
  echo "DEPLOY OK $(date -Is)"
} > "$LOG" 2>&1
tail -3 "$LOG"
