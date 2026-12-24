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

# The preview gate's cookie for this script's own requests (src/lib/security/gate.ts previewToken),
# empty when the site is public. Never printed.
release_preview_cookie() {
  [ -n "${DESHMAP_PREVIEW_KEY:-}" ] || return 0
  printf 'dm_preview=%s' "$(printf 'deshmap-preview-v1:%s' "$DESHMAP_PREVIEW_KEY" | sha256sum | cut -d' ' -f1)"
}

# The new release renders: the map page and the search page (it reads pub through the data layer)
# must be 200 (review round 4: the health check alone, a database round trip exempt from the gate,
# kept a release whose pages threw). Not an /api/ route: those refuse calls from outside the site's
# own pages (card ND1).
release_pages_ok() {
  local origin=$1 cookie code p
  cookie=$(release_preview_cookie)
  for p in / '/search?q=gazipur'; do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 ${cookie:+-b "$cookie"} "$origin$p") || code=000
    [ "$code" = 200 ] || { echo "release check: $p answered $code"; return 1; }
  done
}

# release_units RELEASE UNIT_DIR: the release's systemd unit templates, written for this user.
# A rollback writes the previous release's back too (review round 5): its code must not run
# under the new release's ExecStart, Environment or timer schedule. A deshmap-* unit the release
# does not have is removed, and its name printed so the caller can stop it (review round 6).
release_units() {
  local rel=$1 dir=$2 u
  [ -d "$rel/deploy/units" ] || return 0
  mkdir -p "$dir"
  for u in "$rel"/deploy/units/*; do sed "s#@HOME@#$HOME#g" "$u" > "$dir/$(basename "$u")"; done
  for u in "$dir"/deshmap-*; do
    [ -e "$u" ] || continue
    [ -e "$rel/deploy/units/$(basename "$u")" ] && continue
    rm -f "$u"
    basename "$u"
  done
}
