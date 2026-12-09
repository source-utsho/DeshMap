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

# Pruning keeps the newest three, the current one and the one spared for a rollback.
for t in 140000-cccc 150000-dddd 160000-eeee; do mkdir -p "$S/releases/20261209-$t"; sleep 0.01; touch "$S/releases/20261209-$t"; done
release_prune "$S" "$old" 3
[ -d "$S/releases/20261209-130000-bbbb" ] || fail "pruned the current release"
[ -d "$old" ] || fail "pruned the spared release"
[ -d "$S/releases/20261209-160000-eeee" ] || fail "pruned the newest"
[ "$(ls "$S/releases" | wc -l)" -eq 5 ] || fail "expected 5 releases left, got $(ls "$S/releases" | wc -l)"
echo "release.sh: all passed"
