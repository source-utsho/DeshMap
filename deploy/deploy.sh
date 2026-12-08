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
  curl -fsS http://127.0.0.1:3220/api/health || { echo "HEALTH CHECK FAILED"; exit 1; }
  echo
  echo "DEPLOY OK $(date -Is)"
} > "$LOG" 2>&1
tail -3 "$LOG"
