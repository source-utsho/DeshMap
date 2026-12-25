#!/usr/bin/env bash
# Records one measurement of a location method in app.loc_gate_eval and, when it meets the bar in
# app.loc_gate.threshold, opens the gate (docs/LOCATE.md "Gates"). The database itself refuses to
# open a gate on anything but a passing measurement of that method (trigger app.loc_gate_guard).
# A failing measurement is recorded too and closes the gate.
#
#   etl/build/loc_gate_eval.sh <method> <test_set> <n_eval> <n_hit> "<note>" ['<detail json>']
#   etl/build/loc_gate_eval.sh typed_coords fixture:typed_gps_labels 119 119 "pairs read exactly"
#
# The bar: n_hit / n_eval >= threshold.precision (or parser_precision), and n_eval >= n_min when
# the threshold names one, and the Wilson lower bound (95%) of n_hit / n_eval at least wilson_lo when
# the threshold names one, and the detail's typed_conflict (a share, from the method's back-test) at
# most typed_conflict_max when the threshold names one (missing: failed), and, when the threshold
# names stratum_wrong_max or stratum_n_min, the read's per-list results in the detail
#   {"strata": {"nsdi": {"n": 140, "wrong": 1}, "osm": {"n": 30, "wrong": 0}, ...}}
# with every list's wrong at most stratum_wrong_max and its n at least stratum_n_min, the lists
# exactly the threshold's "lists" when it names them, and the n and wrong adding up to n_eval and
# n_eval - n_hit (missing or malformed: failed; card AH1, gate agent_site_about). Other parts of a
# threshold (disagreement, audits) are measured by their own scripts (scripts/loc-eval.ts) and are
# not judged here: such a method must not use it.
#
# LOC_GATE_DB names the database (default deshmap; the tests use a throwaway deshmap_test_*).
# LOC_GATE_ROLLBACK=1 judges and prints, then rolls back: nothing is recorded and no gate moves.
# Either one says so on stderr, so a variable left exported cannot pass for a live recording. The
# gold branch records through DATABASE_URL and is refused while either is set.
#
# The gold set (docs/LOCATE.md "The gold set"): measured on its holdout half unless told otherwise,
# recorded with test_set 'gold:<split>' and `passed` against the bar; it never opens or closes a gate.
#   etl/build/loc_gate_eval.sh gold <method> [holdout|dev|all]
set -euo pipefail
if [[ "${1:-}" == gold ]]; then
  [[ $# -ge 2 ]] || { sed -n 2,29p "$0"; exit 2; }
  if [[ -n "${LOC_GATE_DB+x}${LOC_GATE_ROLLBACK+x}" ]]; then
    echo "gold records through DATABASE_URL: unset LOC_GATE_DB and LOC_GATE_ROLLBACK first" >&2; exit 2
  fi
  cd "$(dirname "$0")/../.."
  split="${3:-holdout}"
  # Only the holdout half is recorded: rules are tuned on dev (a recorded dev row could open a gate).
  if [[ "$split" == holdout ]]; then exec pnpm -s loc:eval --gold --method "$2" --split holdout --record; fi
  exec pnpm -s loc:eval --gold --method "$2" --split "$split"
fi
[[ $# -ge 5 ]] || { sed -n 2,29p "$0"; exit 2; }
METHOD="$1"; TEST_SET="$2"; N_EVAL="$3"; N_HIT="$4"; NOTE="$5"; DETAIL="${6:-{\}}"
[[ "$N_EVAL" =~ ^[0-9]+$ && "$N_HIT" =~ ^[0-9]+$ ]] || { echo "n_eval and n_hit must be whole numbers" >&2; exit 2; }
DB="${LOC_GATE_DB:-deshmap}"
[[ "$DB" =~ ^deshmap(_test[a-z0-9_]*)?$ ]] || { echo "LOC_GATE_DB must be deshmap or deshmap_test*" >&2; exit 2; }
ROLLBACK="${LOC_GATE_ROLLBACK:-0}"
[[ "$ROLLBACK" == 0 || "$ROLLBACK" == 1 ]] || { echo "LOC_GATE_ROLLBACK is 0 or 1" >&2; exit 2; }
BUILD_REF="$(git -C "$(dirname "$0")" rev-parse --short HEAD 2>/dev/null || echo unknown)"
docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d "$DB" \
  -v method="$METHOD" -v test_set="$TEST_SET" -v n_eval="$N_EVAL" -v n_hit="$N_HIT" -v note="$NOTE" \
  -v detail="$DETAIL" -v build_ref="$BUILD_REF" -v rollback="$ROLLBACK" <<'SQL'
begin;
with g as (
  select method, threshold, coalesce((threshold ->> 'precision')::numeric, (threshold ->> 'parser_precision')::numeric) as bar,
         (threshold ->> 'n_min')::int as n_min, (threshold ->> 'typed_conflict_max')::numeric as conflict_max,
         (threshold ->> 'wilson_lo')::numeric as wilson_min,
         (threshold ->> 'stratum_wrong_max')::int as stratum_wrong_max, (threshold ->> 'stratum_n_min')::int as stratum_n_min,
         -- named lists, even an empty one, fix the strata's keys ([] allows no stratum at all)
         case when threshold ? 'lists'
              then coalesce((select array_agg(x order by x) from jsonb_array_elements_text(threshold -> 'lists') x), '{}') end as lists
    from app.loc_gate where method = :'method'
), m as (
  select :'n_eval'::int as n_eval, :'n_hit'::int as n_hit, :'n_hit'::float8 / nullif(:'n_eval'::int, 0) as p
), w as (
  -- Wilson score lower bound, 95%
  select round(((m.p + 1.96 ^ 2 / (2 * m.n_eval) - 1.96 * sqrt(m.p * (1 - m.p) / m.n_eval + 1.96 ^ 2 / (4 * m.n_eval ^ 2)))
                / (1 + 1.96 ^ 2 / m.n_eval))::numeric, 5) as lo
    from m
), st as (
  -- the read's per-list results; a count that is not a whole JSON number is null (judged malformed)
  select e.key,
         case when jsonb_typeof(e.value -> 'n') = 'number' and e.value ->> 'n' ~ '^[0-9]{1,9}$' then (e.value ->> 'n')::int end as n,
         case when jsonb_typeof(e.value -> 'wrong') = 'number' and e.value ->> 'wrong' ~ '^[0-9]{1,9}$' then (e.value ->> 'wrong')::int end as wrong
    from jsonb_each(case when jsonb_typeof(:'detail'::jsonb -> 'strata') = 'object' then :'detail'::jsonb -> 'strata' else '{}'::jsonb end) e
), s as (
  select count(*) as n_strata, count(*) filter (where n is null or wrong is null or wrong > n) as n_bad,
         sum(n) as sum_n, sum(wrong) as sum_wrong, max(wrong) as max_wrong, min(n) as min_n,
         array_agg(key order by key) as keys
    from st
)
insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, precision, wilson_lo, passed, build_ref, detail, note)
select g.method, :'test_set', m.n_eval, m.n_hit,
       round(m.n_hit::numeric / nullif(m.n_eval, 0), 5),
       w.lo,
       g.bar is not null and m.n_eval > 0 and m.n_hit::numeric / m.n_eval >= g.bar and m.n_eval >= coalesce(g.n_min, 0)
         and (g.wilson_min is null or coalesce(w.lo >= g.wilson_min, false))
         and (g.conflict_max is null or coalesce((:'detail'::jsonb ->> 'typed_conflict')::numeric <= g.conflict_max, false))
         and ((g.stratum_wrong_max is null and g.stratum_n_min is null)
              or coalesce(s.n_strata > 0 and s.n_bad = 0
                          and s.sum_n = m.n_eval and s.sum_wrong = m.n_eval - m.n_hit
                          and (g.stratum_wrong_max is null or s.max_wrong <= g.stratum_wrong_max)
                          and (g.stratum_n_min is null or s.min_n >= g.stratum_n_min)
                          and (g.lists is null or s.keys = g.lists), false)),
       :'build_ref', :'detail'::jsonb, :'note'
  from g, m, w, s
returning eval_id, passed \gset
update app.loc_gate set enabled = :'passed'::bool, last_eval_id = :eval_id, changed_by = 'etl/build/loc_gate_eval.sh',
                        note = left(:'note', 500)
 where method = :'method';
select g.method, g.enabled, e.test_set, e.n_eval, e.n_hit, e.precision, e.wilson_lo, e.passed
  from app.loc_gate g join app.loc_gate_eval e on e.eval_id = g.last_eval_id where g.method = :'method';
\if :rollback
rollback;
\else
commit;
\endif
SQL
if [[ "$ROLLBACK" == 1 ]]; then
  echo "ROLLED BACK: nothing recorded (database $DB)" >&2
elif [[ "$DB" != deshmap ]]; then
  echo "recorded in $DB, not live" >&2
fi
