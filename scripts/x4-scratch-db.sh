#!/usr/bin/env bash
# A throwaway database for the capture session's end-to-end tests (docs/handoff/41-x4-capture.md):
# its own `app` schema, migrated with this branch's migrations (142 included), and `pub` read from
# the real database through postgres_fdw (foreign tables: read-only, nothing is copied). The dev
# server then runs with DATABASE_URL pointing here, so a migration not yet applied to `deshmap`
# (the integration applies it) can be tested end to end without touching `deshmap`'s `app`.
#
#   scripts/x4-scratch-db.sh create    # (re)create deshmap_x4 (then: DATABASE_URL=…/deshmap_x4 pnpm db:migrate)
#   scripts/x4-scratch-db.sh localize  # copy the smaller pub tables in (fast tiles and pages)
#   scripts/x4-scratch-db.sh drop
set -euo pipefail
DB=${X4_DB:-deshmap_x4}
dm() { docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -U deshmap "$@"; }
case "${1:-}" in
  drop)
    dm -d postgres -c "drop database if exists $DB with (force)"
    ;;
  create)
    dm -d postgres -c "drop database if exists $DB with (force)"
    dm -d postgres -c "create database $DB template template_postgis"
    dm -d "$DB" <<SQL
create extension if not exists postgis;
create extension if not exists postgres_fdw;
create extension if not exists pg_trgm;
create extension if not exists unaccent;
create extension if not exists fuzzystrmatch;
-- the container's own socket: trusted, no password stored
create server live_pub foreign data wrapper postgres_fdw
  options (host '/var/run/postgresql', dbname 'deshmap', extensions 'postgis,pg_trgm', fetch_size '5000', updatable 'false');
create user mapping for deshmap server live_pub;
create schema pub;
import foreign schema pub from server live_pub into pub;
SQL
    # public.dm_norm and friends (search): the functions of the live database's public schema that
    # are DeshMap's own (not PostGIS'), copied by definition.
    docker exec deshmap-pg psql -X -At -U deshmap -d deshmap -c "
      select pg_get_functiondef(p.oid) || ';' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'dm\_%'" | { echo "set check_function_bodies = off;"; cat; } | dm -d "$DB"
    ;;
  localize)
    # Foreign tables are slow where a query joins them on a value only known locally (a tile's
    # envelope, a CTE): copy the smaller `pub` tables into local tables with their indexes; the two
    # big ones (record, work) stay foreign. Re-run after a nightly build to see the new data.
    for t in work work_place record_place place place_stat place_summary place_alias road indicator office firm build_info load_log; do
      idx=$(docker exec deshmap-pg psql -X -At -U deshmap -d deshmap -c "select string_agg(regexp_replace(indexdef, ' ON pub\.', ' ON pub.'), ';' || chr(10)) || ';' from pg_indexes where schemaname = 'pub' and tablename = '$t'")
      dm -d "$DB" <<SQL
alter foreign table pub.$t rename to ${t}_remote;
create table pub.$t as select * from pub.${t}_remote;
drop foreign table pub.${t}_remote;
$idx
analyze pub.$t;
SQL
    done
    ;;
  *) echo "usage: $0 create|localize|drop" >&2; exit 2 ;;
esac
