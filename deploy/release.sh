#!/bin/bash
# Release folders for deploy/deploy.sh (review round 3, 9 Dec 2026: the build ran in the folder the
# live server served from; `next build` first empties .next, so pages and scripts answered 500 for
# the whole build, and for good when the build failed).
#
#   $S/releases/<when>-<rev>/   one complete checkout, its node_modules and its build
#   $S/app -> releases/<…>      the release the services run (their WorkingDirectory)
#
# A new release is built beside the running one and only then put in place by renaming a symlink
# over $S/app (atomic); the running processes keep their own folder until they are restarted. The
# previous release stays for a rollback. Sourced, not run; every function takes the service folder.

# The release $S/app points at, as a full path; empty when there is none.
release_current() {
  local s=$1
  [ -L "$s/app" ] && readlink -f "$s/app" || true
}

# Points $S/app at a release, atomically. A plain folder left by an older deploy is kept as a release.
release_switch() {
  local s=$1 target=$2
  if [ -d "$s/app" ] && [ ! -L "$s/app" ]; then
    mkdir -p "$s/releases"
    mv "$s/app" "$s/releases/legacy-$(date +%Y%m%d-%H%M%S)"
  fi
  ln -sfn "$target" "$s/app.switch" && mv -T "$s/app.switch" "$s/app"
}

# Deletes all but the newest $keep releases, never the current one or the one named in $2.
release_prune() {
  local s=$1 spare=${2:-} keep=${3:-3} current n=0 r
  current=$(release_current "$s")
  [ -d "$s/releases" ] || return 0
  # shellcheck disable=SC2045 # names are ours: <date>-<time>-<rev> or legacy-<date>
  for r in $(ls -1t "$s/releases"); do
    n=$((n + 1))
    [ "$n" -le "$keep" ] && continue
    [ "$s/releases/$r" = "$current" ] && continue
    [ -n "$spare" ] && [ "$s/releases/$r" = "$(readlink -f "$spare")" ] && continue
    rm -rf "${s:?}/releases/$r"
  done
}
