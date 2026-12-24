#!/bin/bash
# Tests deploy/release.sh in a scratch folder:  bash deploy/release.test.sh
set -euo pipefail
. "$(dirname "$0")/release.sh"
S=$(mktemp -d)
trap 'rm -rf "$S"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }

# An older deploy's plain folder becomes a release, and the switch puts the new one in place.
mkdir -p "$S/app" && echo old > "$S/app/REVISION"
mkdir -p "$S/releases/20261209-120000-aaaa" && echo a > "$S/releases/20261209-120000-aaaa/REVISION"
release_switch "$S" "$S/releases/20261209-120000-aaaa"
[ -L "$S/app" ] || fail "app is not a symlink"
[ "$(cat "$S/app/REVISION")" = a ] || fail "app does not show the new release"
ls "$S/releases" | grep -q '^legacy-' || fail "the plain folder was not kept"
[ "$(release_current "$S")" = "$S/releases/20261209-120000-aaaa" ] || fail "current"

# A process inside the old release keeps its files while the next one goes in.
mkdir -p "$S/releases/20261209-130000-bbbb" && echo b > "$S/releases/20261209-130000-bbbb/REVISION"
old=$(release_current "$S")
release_switch "$S" "$S/releases/20261209-130000-bbbb"
[ "$(cat "$S/app/REVISION")" = b ] || fail "second switch"
[ "$(cat "$old/REVISION")" = a ] || fail "the previous release was touched"

# A release's units are written for this user; a rollback writes the previous release's back.
mkdir -p "$S/releases/20261209-120000-aaaa/deploy/units" "$S/releases/20261209-130000-bbbb/deploy/units"
echo 'ExecStart=@HOME@/old' > "$S/releases/20261209-120000-aaaa/deploy/units/x.service"
echo 'ExecStart=@HOME@/new' > "$S/releases/20261209-130000-bbbb/deploy/units/x.service"
release_units "$S/releases/20261209-130000-bbbb" "$S/units"
[ "$(cat "$S/units/x.service")" = "ExecStart=$HOME/new" ] || fail "units of the new release"
release_units "$S/releases/20261209-120000-aaaa" "$S/units"
[ "$(cat "$S/units/x.service")" = "ExecStart=$HOME/old" ] || fail "units written back on a rollback"
release_units "$S/releases/none" "$S/units" || fail "a release without units"
# A deshmap unit the release does not have is removed and named (review round 6).
echo 'ExecStart=@HOME@/only-new' > "$S/units/deshmap-only-new.service"
gone=$(release_units "$S/releases/20261209-120000-aaaa" "$S/units")
[ "$gone" = deshmap-only-new.service ] || fail "a unit only the failed release had was not named: $gone"
[ ! -e "$S/units/deshmap-only-new.service" ] || fail "a unit only the failed release had was kept"
[ -e "$S/units/x.service" ] || fail "the release's own unit was removed"
grep -q 'restart deshmap-tiles deshmap-web deshmap-worker' <(sed -n '/release_units "\$PREV"/,/rolled back/p' "$(dirname "$0")/deploy.sh") \
  || fail "the rollback does not restart the tile server"

# Pruning keeps the newest three, the current one and the one spared for a rollback.
for t in 140000-cccc 150000-dddd 160000-eeee; do mkdir -p "$S/releases/20261209-$t"; sleep 0.01; touch "$S/releases/20261209-$t"; done
release_prune "$S" "$old" 3
[ -d "$S/releases/20261209-130000-bbbb" ] || fail "pruned the current release"
[ -d "$old" ] || fail "pruned the spared release"
[ -d "$S/releases/20261209-160000-eeee" ] || fail "pruned the newest"
[ "$(ls "$S/releases" | wc -l)" -eq 5 ] || fail "expected 5 releases left, got $(ls "$S/releases" | wc -l)"
echo "release.sh: all passed"

# The page check sends the preview cookie and wants 200 from the map and from the search page.
curl() { # stub: 200 only with the right cookie, 500 for /search when BROKEN_API is set
  local cookie="" url=""
  while [ $# -gt 0 ]; do case "$1" in -b) cookie=$2; shift 2 ;; -o|-w|--max-time) shift 2 ;; -s) shift ;; *) url=$1; shift ;; esac; done
  if [ "$cookie" != "dm_preview=$(printf 'deshmap-preview-v1:k1' | sha256sum | cut -d' ' -f1)" ]; then printf 404; return 0; fi
  case "$url" in *"/search?"*) [ -n "${BROKEN_API:-}" ] && { printf 500; return 0; } ;; esac
  printf 200
}
DESHMAP_PREVIEW_KEY=k1 release_pages_ok http://x >/dev/null || fail "pages_ok with the key"
DESHMAP_PREVIEW_KEY=k1 BROKEN_API=1 release_pages_ok http://x >/dev/null && fail "pages_ok passed a broken search page"
DESHMAP_PREVIEW_KEY=wrong release_pages_ok http://x >/dev/null && fail "pages_ok passed without the right cookie"
unset -f curl
echo "release.sh page check: all passed"
