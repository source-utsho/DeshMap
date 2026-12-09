#!/bin/bash
# Tests that a refresh which waited for the lock runs the release that is live once it has it
# (review round 5):  bash etl/refresh.test.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
S=$(mktemp -d)
trap 'rm -rf "$S"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }

for r in 20261210-010000-aaaa 20261210-020000-bbbb; do
  mkdir -p "$S/releases/$r"
  cp -r "$HERE" "$S/releases/$r/etl"
done
ln -s "$S/releases/20261210-020000-bbbb" "$S/app"
printf 'DESHMAP_EXPORT_DIR=%s\n' "$S/export" > "$S/env"
export DESHMAP_ENV="$S/env" DESHMAP_APP_LINK="$S/app"
unset DESHMAP_LOCK_HELD DESHMAP_REEXEC

# a run started from the outgoing release goes on in the live one
got=$(bash "$S/releases/20261210-010000-aaaa/etl/refresh.sh" lock-check 2>/dev/null)
[ "$got" = "$S/releases/20261210-020000-bbbb/etl" ] || fail "ran $got, not the live release"
# the live release runs itself
got=$(bash "$S/app/etl/refresh.sh" lock-check 2>/dev/null)
[ "$got" = "$S/releases/20261210-020000-bbbb/etl" ] || fail "live release ran $got"
# a working copy (not a release) is never swapped for the deployed one
got=$(bash "$HERE/refresh.sh" lock-check 2>/dev/null)
[ "$got" = "$(cd "$HERE" && pwd -P)" ] || fail "a working copy ran $got"
echo "refresh.test.sh: passed"
