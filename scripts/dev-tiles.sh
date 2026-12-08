#!/usr/bin/env bash
# Serves the basemap for local work: `pmtiles serve` on 127.0.0.1:3221, the same thing the
# deshmap-tiles service runs in production. Next.js passes /basemap/* on to it (next.config.ts), so
# the browser only ever talks to the site's own origin.
#
#   scripts/dev-tiles.sh            # foreground; Ctrl-C to stop
#
# Tiles are then at http://127.0.0.1:3221/<tileset>/{z}/{x}/{y}.mvt, where <tileset> is the name of
# a .pmtiles file in the basemap folder (default tileset: bd-20261208, see src/lib/map/config.ts).
set -euo pipefail

SERVICE_DIR="${DESHMAP_SERVICE_DIR:-$HOME/services/deshmap}"
PMTILES="${DESHMAP_PMTILES_BIN:-$SERVICE_DIR/bin/pmtiles}"
BASEMAP_DIR="${DESHMAP_BASEMAP_DIR:-${DESHMAP_DATA_DIR:-$SERVICE_DIR/data}/basemap}"
PORT="${DESHMAP_TILES_PORT:-3221}"

if [[ ! -x "$PMTILES" ]]; then
  echo "pmtiles binary not found at $PMTILES" >&2
  exit 1
fi
if ! compgen -G "$BASEMAP_DIR/*.pmtiles" > /dev/null; then
  echo "no .pmtiles file in $BASEMAP_DIR" >&2
  exit 1
fi

exec "$PMTILES" serve "$BASEMAP_DIR" --interface=127.0.0.1 --port="$PORT" --cache-size=128
