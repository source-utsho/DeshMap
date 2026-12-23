#!/usr/bin/env bash
# Hourly: update the live pub in place for the tenders the hourly copy brought into src
# (etl/build/tenders.sql). Called by `etl/refresh.sh tenders` with DESHMAP_TENDERS_SINCE.
#
#   DESHMAP_TENDERS_SINCE='2026-12-09 01:00+00' etl/build/tenders.sh
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${DESHMAP_TENDERS_SINCE:?DESHMAP_TENDERS_SINCE is not set}"
dm() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" deshmap-pg \
         psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d deshmap "$@"; }

# The refresh lock (etl/refresh.sh holds it and says so in DESHMAP_LOCK_HELD): run by hand, this
# must not overlap a nightly build or swap.
if [[ -z "${DESHMAP_LOCK_HELD:-}" ]]; then
  : "${DESHMAP_EXPORT_DIR:?DESHMAP_EXPORT_DIR is not set (source the settings file first)}"
  exec 9>"$DESHMAP_EXPORT_DIR/.refresh.lock"
  flock -n 9 || { echo "tenders.sh: a refresh, build or swap is running; nothing done" >&2; exit 0; }
fi

if [[ "$(dm -At -c "select to_regclass('pub.work') is not null and to_regclass('pub.record') is not null")" != t ]]; then
  echo "tenders.sh: pub is not built yet; nothing to update" >&2
  exit 0
fi
# The rules in schema etl must be the ones the live pub was built with. build.sh installs new
# rules before it builds and nothing puts the old ones back, so after a nightly build that changed
# the rules and then failed, this exits 1 every hour (pub takes no new tenders) until a nightly
# run succeeds. The rules are not reloaded here: new rules on the old pub would mix two rule sets
# in one table. A rule the deployed tenders.sql calls (etl.fill_tender_office) is not there
# until the first nightly build after the deploy installs it: the same exit until then.
if [[ "$(dm -At -c "select to_regclass('pub.build_info') is not null and to_regprocedure('etl.rules_md5()') is not null
                         and to_regprocedure('etl.fill_tender_office(regclass,text[])') is not null
                         and (select rules_md5 from pub.build_info) = etl.rules_md5()")" != t ]]; then
  echo "tenders.sh: the rules in schema etl are not the ones pub was built with (a nightly build changed them and did not swap); pub is not updated until the next good nightly run" >&2
  exit 1
fi
dm -f - < "$HERE/views.sql"
trap 'dm -c "drop view if exists etl.v_tender_record, etl.v_tender_plan" >/dev/null 2>&1 || true' EXIT
dm -v since="$DESHMAP_TENDERS_SINCE" -f - < "$HERE/tenders.sql"
