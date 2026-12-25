#!/bin/bash
# Builds the committed code of this checkout as a new release in ~/services/deshmap/releases, points
# ~/services/deshmap/app at it and restarts the services; when the new release is not healthy it
# goes back to the previous one, its systemd units included (deploy/release.sh). Run from the repository:
#   deploy/deploy.sh [git-ref]   (default: HEAD)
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
    # A test switch (C16 A4): it turns on the file sender and Facebook's test hosts on loopback.
    [ -z "${DESHMAP_E2E+set}" ] || { echo "SETTINGS: DESHMAP_E2E must not be in the live settings (tests only)"; exit 1; }
    [ -r "${DESHMAP_BACKUP_KEY_FILE:-/nonexistent}" ] && age-keygen -y "$DESHMAP_BACKUP_KEY_FILE" >/dev/null 2>&1 \
      || { echo "SETTINGS: DESHMAP_BACKUP_KEY_FILE must name a readable age key (deploy/install.sh makes one)"; exit 1; }
    # Said every deploy, not refused (where copies go is the owner's choice): without a remote every
    # backup, and the key that opens it, sits on this one disk (review round 2).
    [ -n "${DESHMAP_BACKUP_REMOTE:-}" ] \
      || echo "WARNING: DESHMAP_BACKUP_REMOTE is not set: backups stay on this server's own disk, beside the database and the key"
  ) || { echo "DEPLOY REFUSED"; exit 1; }
  # Each release is built in a folder of its own (deploy/release.sh); the site keeps serving the
  # running one until the new one is built and switched in, and a failed build changes nothing.
  . "$REPO/deploy/release.sh"
  REV=$(git -C "$REPO" rev-parse "$REF")
  REL=$S/releases/$(date +%Y%m%d-%H%M%S)-${REV:0:10}
  PREV=$(release_current "$S")
  mkdir -p "$REL" "$U"
  git -C "$REPO" archive "$REF" | tar -x -C "$REL" || { echo "UNPACK FAILED (the site is unchanged)"; exit 1; }
  echo "$REV" > "$REL/REVISION"
  # The build cache of the running release makes the build faster; it is copied, never shared.
  [ -n "$PREV" ] && [ -d "$PREV/.next/cache" ] && { mkdir -p "$REL/.next"; cp -a "$PREV/.next/cache" "$REL/.next/cache"; }
  cd "$REL" || exit 1
  set -a; . "$S/deshmap.env"; set +a
  pnpm install --frozen-lockfile && NODE_ENV=production pnpm build \
    || { echo "BUILD FAILED: the site still runs ${PREV:-nothing} ($REL left for a look)"; exit 1; }
  # A data refresh (etl/refresh.sh, nightly 07:10 and hourly :35) runs its steps one after another
  # from the release it started in; a switch halfway would run the rest from the new release on
  # data the old one loaded (review round 4). Wait for it, and hold its lock until the end.
  exec 9>"$DESHMAP_EXPORT_DIR/.refresh.lock"
  flock -w 3600 9 || { echo "A DATA REFRESH held its lock for an hour: the site still runs ${PREV:-nothing}"; exit 1; }
  # Migrations add to the schema; the running release keeps working on it until the restart.
  pnpm db:migrate || { echo "MIGRATION FAILED: the site still runs ${PREV:-nothing}"; exit 1; }
  # (a unit only the old release had is stopped: its file is gone)
  for gone in $(release_units "$REL" "$U"); do systemctl --user stop "$gone" || true; done
  systemctl --user daemon-reload
  release_switch "$S" "$REL"
  systemctl --user enable --now deshmap-tiles deshmap-web deshmap-worker deshmap-refresh.timer deshmap-refresh-tenders.timer deshmap-backup.timer
  systemctl --user restart deshmap-tiles deshmap-web deshmap-worker
  # The health answer includes a database round trip (src/app/api/health/route.ts).
  healthy() {
    for _ in $(seq 1 20); do
      curl -fsS http://127.0.0.1:3220/api/health 2>/dev/null | grep -q '"db":true' && return 0
      sleep 2
    done
    return 1
  }
  if ! systemctl --user is-active deshmap-tiles deshmap-web deshmap-worker deshmap-refresh.timer deshmap-refresh-tenders.timer deshmap-backup.timer \
     || ! healthy || ! release_pages_ok http://127.0.0.1:3220; then
    if [ -n "$PREV" ]; then
      release_switch "$S" "$PREV"
      # and its own units, or its code would run under the new release's (review round 5); the
      # tile server restarts too, or a changed tile unit kept running (review round 6), and a
      # unit only the failed release had is stopped
      for gone in $(release_units "$PREV" "$U"); do systemctl --user stop "$gone" || true; done
      systemctl --user daemon-reload
      systemctl --user restart deshmap-tiles deshmap-web deshmap-worker
      echo "NOT HEALTHY: rolled back to $PREV"
    else
      echo "NOT HEALTHY (no earlier release to go back to)"
    fi
    exit 1
  fi
  release_prune "$S" "$PREV" 3
  echo
  echo "DEPLOY OK $(date -Is)"
} > "$LOG" 2>&1
tail -3 "$LOG"
