#!/usr/bin/env bash
# Runs one build step on private schemas, so a rule change can be tried in minutes instead of a
# refresh. No rows of the live pub, pub_next, bld, src or gz change (checked on the row counters
# afterwards), and a step that would truncate, grant on, or make, change or drop an object in a live
# schema is refused by a scan before it runs (etl/lib/try-plan.ts liveWrites).
#
#   set -a; . ~/services/deshmap/deshmap.env; set +a
#   etl/try.sh 36                 # step 36_locate.sql
#   etl/try.sh 37_rhd --keep      # keep the private schemas afterwards, to look at the rows
#   etl/try.sh 36 --wait          # wait for the refresh lock instead of refusing
#   etl/try.sh 50 --tag me2       # another set of private schemas (default tag: your user name)
#   etl/try.sh 36 --replace       # drop this tag's schemas left by an earlier run (else it refuses)
#
# What it does (docs/ARCHITECTURE.md "Trying one build step"):
#   1. takes the refresh lock, or refuses while a refresh or another hand run holds it;
#   2. makes try_<tag>_pub (stands for pub_next), try_<tag>_bld and try_<tag>_etl, and loads the
#      rules of this working copy into try_<tag>_etl (00_rules.sql, the hooks, the functions other
#      steps define, test_rules.sql, and views.sql for a step that reads those views);
#   3. rewrites the step's SQL so pub_next, bld and etl name the private schemas (etl/lib/try-plan.ts);
#      it refuses a step that would still write a live schema;
#   4. seeds the private schemas from the live pub and bld: every table the step reads or changes
#      is copied (plain tables: nothing private may refer to pub or bld, or it would block the swap
#      and the next build); a table the step makes itself is left out. Rows a later step added to a
#      seed are taken out with that step's own delete by method (37_rhd's rhd_* rows of
#      bld.record_place, for step 36); what cannot be taken out is reported, with its rows;
#   5. runs the step (it prints its own counts), then the rows of every table it wrote against the
#      live table of the same name;
#   6. drops the private schemas, unless --keep (views over src are dropped even then: they would
#      block the next copy into src).
#
# The live tables are what the whole of the last build left. What later steps added is taken out
# (step 4); a change a later step made in place, or rows it added without its own delete, cannot be,
# and then the run ends saying its counts are not a build's. Counts are a guide to what a change
# does, not a rebuild. LOC_EVAL=1 runs step 36 with its back-test, as build.sh.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

usage() { sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2; exit 2; }
STEP="" KEEP=0 WAIT=0 REPLACE=0 TAG="$(id -un | tr -cd 'a-z0-9')"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --keep) KEEP=1; shift ;;
    --wait) WAIT=1; shift ;;
    --replace) REPLACE=1; shift ;;
    --tag) TAG="$2"; shift 2 ;;
    -h|--help) usage ;;
    -*) echo "try.sh: unknown option $1" >&2; usage ;;
    *) [[ -z "$STEP" ]] || usage; STEP="$1"; shift ;;
  esac
done
[[ -n "$STEP" ]] || usage
[[ "$TAG" =~ ^[a-z][a-z0-9]{0,20}$ ]] || die "the tag must be lower-case letters and digits, starting with a letter (got '$TAG')"

BUILD="$ETL_DIR/build"
ROOT="$(cd "$ETL_DIR/.." && pwd)"
shopt -s nullglob
files=("$BUILD/${STEP}"*.sql)
shopt -u nullglob
steps=()
for f in "${files[@]}"; do [[ "$(basename "$f")" =~ ^[0-9][0-9]_[a-z0-9_]+\.sql$ ]] && steps+=("$f"); done
(( ${#steps[@]} == 1 )) || die "step '$STEP' names ${#steps[@]} build steps ($(cd "$BUILD" && ls [0-9][0-9]_*.sql | tr '\n' ' '))"
STEP_FILE="${steps[0]}"
STEP_NAME="$(basename "$STEP_FILE" .sql)"
[[ "$STEP_NAME" != 00_rules ]] || die "00_rules.sql is loaded into try_${TAG}_etl for every step; name the step to run with it"

P="try_${TAG}_pub" B="try_${TAG}_bld" E="try_${TAG}_etl"
# the rules of this working copy, in build.sh's order (views.sql last: the views over src)
RULES=("$BUILD/00_rules.sql" "$BUILD/loc_agent_rules.sql" "$BUILD/hooks/site_place_key.sql" "$BUILD/hooks/site_confirm.sql")
# the other steps, for the functions they define (step 36 calls 35_sharpen.sql's etl.read_place)
# and the steps after it in a build (name order, as build.sh), whose changes to the seeds are undone
OTHERS=() LATER=()
for f in "$BUILD"/[0-9][0-9]_*.sql; do
  [[ "$f" == "$STEP_FILE" || "$f" == "$BUILD/00_rules.sql" ]] || OTHERS+=("$f")
  [[ "$f" > "$STEP_FILE" ]] && LATER+=("$f")
done
# tsx from the nearest node_modules up from the repo (a release has its own; a worktree uses its
# main checkout's, as Node's own module lookup does)
TSX=""
for d in "$ROOT" "$ROOT/.." "$ROOT/../.." "$ROOT/../../.." "$ROOT/../../../.."; do
  [[ -x "$d/node_modules/.bin/tsx" ]] && { TSX="$d/node_modules/.bin/tsx"; break; }
done
[[ -n "$TSX" ]] || die "no node_modules/.bin/tsx in or above $ROOT (pnpm install first)"
plan() { "$TSX" "$ETL_DIR/lib/try-plan.ts" "$@"; }
# As build.sh: no parallel hash joins (the container's 1 GB of shared memory).
dm() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning -c enable_parallel_hash=off" "$DM_CONTAINER" \
         psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U "$DM_USER" -d "$DM_DB" "$@"; }

# One heavy job at a time: never beside a refresh, an hourly update or another hand run.
if [[ -z "${DESHMAP_LOCK_HELD:-}" ]]; then
  exec 9>"$DESHMAP_EXPORT_DIR/.refresh.lock"
  if (( WAIT )); then
    flock -w 7200 9 || die "the refresh lock was held for two hours"
  else
    flock -n 9 || die "a refresh or another hand run holds the refresh lock; try again later, or pass --wait"
  fi
  export DESHMAP_LOCK_HELD=1
fi

unsafe="$(plan unsafe "$TAG" "$STEP_FILE" "${RULES[@]}" "$BUILD/views.sql" "$BUILD/test_rules.sql" <(plan functions "$TAG" "${OTHERS[@]}"))"
[[ -z "$unsafe" ]] || die "$STEP_NAME would still write a live schema after the rewrite; not run:
$unsafe"

# The views in private schemas (those matching the pattern) that depend on a live schema, as drop
# statements: one over src would block the next copy into src, one over pub or bld the swap.
live_views() {
  dm -At -c "select format('drop %s if exists %I.%I cascade;', case c.relkind when 'm' then 'materialized view' else 'view' end, n.nspname, c.relname)
               from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname like '$1' and c.relkind in ('v', 'm')
                and exists (select 1 from pg_rewrite w join pg_depend d on d.objid = w.oid
                              join pg_class t on t.oid = d.refobjid join pg_namespace tn on tn.oid = t.relnamespace
                             where w.ev_class = c.oid and tn.nspname in ('src', 'src_next', 'src_incr', 'pub', 'pub_next', 'bld'))" < /dev/null
}

# A run killed hard (SIGKILL, out of memory) leaves its views behind, and the next nightly's copy
# into src fails on them: drop any such view of any try.sh run first.
left="$(live_views 'try\_%')"
if [[ -n "$left" ]]; then
  log "try: dropping views an earlier run left over live tables: $(echo "$left" | sed -E 's/^drop (materialized )?view if exists ([^ ]+) cascade;$/\2/' | paste -sd' ')"
  echo "$left" | dm -f - >/dev/null
fi

# The default tag is shared by everyone on this login: never drop schemas another run kept without
# being told to.
old="$(dm -At -c "select string_agg(format('%s (%s)', nspname, coalesce(obj_description(oid, 'pg_namespace'), 'made by an older try.sh, age unknown')), ', ' order by nspname)
                    from pg_namespace where nspname in ('$P', '$B', '$E')" < /dev/null)"
if [[ -n "$old" ]] && (( ! REPLACE )); then
  die "the schemas of tag '$TAG' exist already: $old. Pass --replace to drop them, or --tag <another>"
fi

cleanup() {
  if (( KEEP )); then
    live_views "try\_${TAG}\_%" | dm -f - >/dev/null 2>&1 || log "try: could not drop the private views over src, pub or bld; drop them before the next refresh"
    log "try: kept $P, $B and $E (drop them with: drop schema $P, $B, $E cascade)"
  else
    dm -c "drop schema if exists $P, $B, $E cascade" >/dev/null 2>&1 || log "try: could not drop $P, $B, $E"
  fi
}
trap cleanup EXIT

T0=$SECONDS
log "try $STEP_NAME: private schemas $P, $B, $E"
made="made by try.sh $STEP_NAME, $(date '+%F %T')"
dm -c "drop schema if exists $P, $B, $E cascade" -c "create schema $P" -c "create schema $B" -c "create schema $E" \
   -c "comment on schema $P is '$made'" -c "comment on schema $B is '$made'" -c "comment on schema $E is '$made'" >/dev/null
# Into an empty schema a function may be created before one it calls (the live etl already has
# them all), so bodies are checked when called, as pg_dump loads them; test_rules.sql calls them all.
for f in "${RULES[@]}"; do
  { echo 'set check_function_bodies = off;'; plan rewrite "$TAG" "$f"; } | dm -f - >/dev/null
done
{ echo 'set check_function_bodies = off;'; plan functions "$TAG" "${OTHERS[@]}"; } | dm -f - >/dev/null
plan rewrite "$TAG" "$BUILD/test_rules.sql" | dm -f - >/dev/null
# The views over src only for a step that reads them (10_links, 20_record): a view over src left by a
# killed run blocks the nightly.
if grep -q 'v_tender_' "$STEP_FILE"; then
  plan rewrite "$TAG" "$BUILD/views.sql" | dm -f - >/dev/null
fi
log "try: rules of this working copy loaded into $E and tested ($((SECONDS - T0)) s)"

# A plain copy, never a view: an object that refers to pub or bld would stop swap.sh (which renames
# pub) and 10_links.sql (which drops bld), as a scratch view on pub did on 24 Dec 2026.
dm -f - >/dev/null <<SQL
create function $E.try_seed(live_schema text, try_schema text, t text, how text) returns text language plpgsql as \$f\$
declare
  kind "char"; cols text; n bigint; r record;
begin
  select c.relkind into kind from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = live_schema and c.relname = t;
  if kind is null then return 'not in ' || live_schema; end if;
  if kind <> 'r' then
    execute format('create table %I.%I as select * from %I.%I', try_schema, t, live_schema, t);
    get diagnostics n = row_count;
    execute format('analyze %I.%I', try_schema, t);
    return 'copy of a view, ' || n || ' rows';
  end if;
  execute format('create table %I.%I (like %I.%I including all)', try_schema, t, live_schema, t);
  select string_agg(quote_ident(attname), ', ' order by attnum) into cols from pg_attribute
   where attrelid = format('%I.%I', live_schema, t)::regclass and attnum > 0 and not attisdropped and attgenerated = '';
  execute format('insert into %I.%I (%s) overriding system value select %s from %I.%I', try_schema, t, cols, cols, live_schema, t);
  get diagnostics n = row_count;
  -- a serial column of the copy would draw from the live sequence: it gets its own
  for r in select a.attname from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
            where a.attrelid = format('%I.%I', try_schema, t)::regclass and pg_get_expr(d.adbin, d.adrelid) like 'nextval(%' loop
    execute format('create sequence %I.%I', try_schema, t || '_' || r.attname || '_seq');
    execute format('select setval(%L, coalesce((select max(%I) from %I.%I), 0) + 1, false)',
                   format('%I.%I', try_schema, t || '_' || r.attname || '_seq'), r.attname, try_schema, t);
    execute format('alter table %I.%I alter column %I set default nextval(%L)', try_schema, t, r.attname,
                   format('%I.%I', try_schema, t || '_' || r.attname || '_seq'));
  end loop;
  execute format('analyze %I.%I', try_schema, t);
  return how || ', ' || n || ' rows';
end \$f\$;
SQL

t0=$SECONDS
n_seed=0
seeds="$(plan tables "$TAG" "$STEP_FILE" "${RULES[@]}" "${OTHERS[@]}")"
while IFS=$'\t' read -r schema table how; do
  [[ -z "$schema" || "$how" == none ]] && continue
  [[ "$table" =~ ^[a-z_][a-z0-9_]*$ ]] || die "odd table name $table"
  if [[ "$schema" == pub ]]; then live=pub; mine=$P; else live=bld; mine=$B; fi
  t1=$SECONDS
  got="$(dm -At -c "select $E.try_seed('$live', '$mine', '$table', '$how')" < /dev/null)"  # (not the list's stdin)
  log "try: seed $mine.$table: $got ($((SECONDS - t1)) s)"
  n_seed=$((n_seed + 1))
done <<< "$seeds"
log "try: $n_seed tables seeded from live pub and bld in $((SECONDS - t0)) s"

# The seeds are what the whole last build left. Rows a later step added are taken out again with
# that step's own delete by method; what cannot be taken out is said here and again at the end, so
# the counts are not read as a build's.
NOT_BUILD=()
later="$(plan later "$TAG" "$STEP_FILE" "${RULES[@]}" "${OTHERS[@]}" -- "${LATER[@]}")"
while IFS=$'\t' read -r kind table lstep what mark; do
  [[ -z "$kind" ]] && continue
  if [[ "$kind" == undo ]]; then
    got="$(dm -At -c "with d as ($what returning 1) select count(*) from d" -c "analyze $table" < /dev/null)"
    log "try: seed $table: $got rows taken out that $lstep adds later in a build"
  else
    if [[ "$mark" != - ]]; then n="$(dm -At -c "select count(*) from $table where $mark" < /dev/null)"; else n="unknown"; fi
    log "try: seed $table keeps what $lstep does later in a build ($what; rows: $n); not undone"
    [[ "$n" == 0 ]] || NOT_BUILD+=("$table: $lstep $what (rows: $n)")
  fi
done <<< "$later"

# Rows written into a live build schema while this runs (the lock keeps every other job out) mean
# the step reached one: say so loudly.
live_writes() {
  dm -At -c "select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0) from pg_stat_user_tables
              where schemaname in ('pub', 'pub_next', 'bld', 'src', 'gz')"
}
w0="$(live_writes)"
t0=$SECONDS
log "try: $STEP_NAME"
plan rewrite "$TAG" "$STEP_FILE" | dm -v loc_eval="${LOC_EVAL:-0}" -v b="$B" -v pn="$P" -f -
STEP_S=$((SECONDS - t0))
log "try: $STEP_NAME done in $STEP_S s"

echo
echo "tables $STEP_NAME wrote, rows against the live table of the same name:"
dm -f - <<SQL
create function pg_temp.n(s text, t text) returns bigint language plpgsql as \$f\$
declare n bigint;
begin
  if to_regclass(format('%I.%I', s, t)) is null then return null; end if;
  execute format('select count(*) from %I.%I', s, t) into n;
  return n;
end \$f\$;
select x.try_table, x.live, x.try, x.try - x.live as difference
  from (select format('%s.%s', n.nspname, c.relname) as try_table,
               pg_temp.n(case n.nspname when '$P' then 'pub' else 'bld' end, c.relname) as live,
               pg_temp.n(n.nspname, c.relname) as try
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname in ('$P', '$B') and c.relkind = 'r') x
 order by (x.try is distinct from x.live) desc, x.try_table;
SQL
w1="$(live_writes)"
if [[ "$w0" != "$w1" ]]; then
  log "try: WARNING: $((w1 - w0)) rows of live pub / pub_next / bld / src / gz changed while $STEP_NAME ran; check what wrote them"
  exit 1
fi
for x in "${NOT_BUILD[@]}"; do
  log "try: NOT a build's input: the seed of $x"
done
(( ${#NOT_BUILD[@]} == 0 )) || log "try: so these counts are not what $STEP_NAME makes in a build (see the lines above)"
log "try: $STEP_NAME: step $STEP_S s, all $((SECONDS - T0)) s; no rows of live pub, pub_next, bld, src or gz changed (row counters; truncate, grants and DDL on live schemas were refused by the scan before the run)"
