#!/usr/bin/env bash
# Puts the checked staging schema pub_next in place of pub, in one transaction: a reader sees the
# old pub or the new one, never a mix. Run by etl/refresh.sh after etl/check/run.sh passed.
#
# It refuses (exit 1, pub untouched) when pub_next is missing or incomplete, or when an object
# outside pub depends on a pub table: renaming the schema would carry that object along and the
# final DROP … CASCADE would remove it. Such a view or key belongs to the app schema's owner and
# has to be made independent of pub (refer by record_id, docs/DATA.md) before the swap can run.
set -euo pipefail

# The refresh lock (etl/refresh.sh holds it and says so in DESHMAP_LOCK_HELD): run by hand, this
# waits for a nightly refresh or an hourly update to finish instead of running beside it.
if [[ -z "${DESHMAP_LOCK_HELD:-}" ]]; then
  : "${DESHMAP_EXPORT_DIR:?DESHMAP_EXPORT_DIR is not set (source the settings file first)}"
  exec 9>"$DESHMAP_EXPORT_DIR/.refresh.lock"
  flock -w 7200 9 || { echo "$(basename "$0"): another refresh held the lock for two hours" >&2; exit 1; }
  export DESHMAP_LOCK_HELD=1
fi

dm() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" deshmap-pg \
         psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d "${DESHMAP_SWAP_DB:-deshmap}" "$@"; }
# (DESHMAP_SWAP_DB: etl/build/from.test.sh runs the refusals on its scratch database)
log() { printf '%s %s\n' "$(TZ=Asia/Dhaka date '+%F %T')" "$*" >&2; }

# (etl/refresh.sh from --unverified: built past the safety checks, for measuring only; marked on
# the schema from the start and in build_info once step 90 has made it)
unverified="$(dm -At -c "select coalesce(obj_description(to_regnamespace('pub_next'), 'pg_namespace') like 'unverified%', false)")"
if [[ "$unverified" == f && "$(dm -At -c "select to_regclass('pub_next.build_info') is not null")" == t ]]; then
  unverified="$(dm -At -c "select coalesce(bool_or(to_jsonb(b) ->> 'build_mode' = 'unverified'), false) from pub_next.build_info b")"
fi
if [[ "$unverified" != f ]]; then
  log "swap: pub_next was built by 'etl/refresh.sh from --unverified'; it is never swapped; pub is unchanged"; exit 1
fi

missing="$(dm -At -c "
  select string_agg(t, ', ') from unnest(array['place','place_alias','road','record','record_place','work','work_place','firm',
         'office','place_stat','place_summary','indicator','load_log','build_info','work_road','work_about']) t
   where to_regclass('pub_next.' || t) is null")"
if [[ -n "$missing" ]]; then
  log "swap: pub_next lacks $missing; pub is unchanged"; exit 1
fi

outside="$(dm -At -c "
  select string_agg(distinct dn.nspname || '.' || dc.relname, ', ')
    from pg_depend d
    join pg_class pc on pc.oid = d.refobjid join pg_namespace pn on pn.oid = pc.relnamespace
    join pg_rewrite r on r.oid = d.objid
    join pg_class dc on dc.oid = r.ev_class join pg_namespace dn on dn.oid = dc.relnamespace
   where pn.nspname = 'pub' and dn.nspname not in ('pub', 'pub_next')
  ")"
fk_outside="$(dm -At -c "
  select string_agg(distinct cn.nspname || '.' || cc.relname, ', ')
    from pg_constraint k
    join pg_class rc on rc.oid = k.confrelid join pg_namespace rn on rn.oid = rc.relnamespace
    join pg_class cc on cc.oid = k.conrelid join pg_namespace cn on cn.oid = cc.relnamespace
   where k.contype = 'f' and rn.nspname = 'pub' and cn.nspname not in ('pub', 'pub_next')")"
if [[ -n "$outside$fk_outside" ]]; then
  log "swap: objects outside pub depend on pub ($outside $fk_outside); pub is unchanged"; exit 1
fi

dm -c "drop schema if exists pub_old cascade"   # left over from an interrupted swap
t0=$SECONDS
dm <<'SQL'
\set ON_ERROR_STOP on
begin;
set local lock_timeout = '2min';
create schema if not exists pub;
alter schema pub rename to pub_old;
alter schema pub_next rename to pub;
commit;
SQL
log "swap: pub_next is now pub ($((SECONDS - t0)) s)"
# The old tables go after the commit; this waits only for queries still reading them. The swap
# has already happened: a failure here only leaves pub_old, which the next swap drops.
if dm -c "drop schema pub_old cascade"; then
  log "swap: old pub dropped"
else
  log "swap: done, but the old pub could not be dropped yet; it stays as pub_old until the next swap"
fi
