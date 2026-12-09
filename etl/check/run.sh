#!/usr/bin/env bash
# Checks of docs/DATA.md §7 on the staging schema (default pub_next), run by etl/refresh.sh
# before the swap. Exit status non-zero = do not swap.
#
#   set -a; . ~/services/deshmap/deshmap.env; set +a
#   etl/check/run.sh [schema]
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCHEMA="${1:-pub_next}"
cd "$ROOT"
exec node_modules/.bin/tsx etl/check/reconcile.ts --schema "$SCHEMA"
