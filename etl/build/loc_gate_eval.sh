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
# the threshold names one, and the detail's typed_conflict (a share, from the method's back-test) at
# most typed_conflict_max when the threshold names one (missing: failed), and the Wilson 95% lower
# bound of n_hit / n_eval at least wilson_lo_min when the threshold names it (card RD1's gates).
# Other parts of a threshold (wilson_lo, disagreement, audits) are measured by their own scripts (scripts/loc-eval.ts) and are
# not judged here: such a method must not use it.
#
# The gold set (docs/LOCATE.md "The gold set"): measured on its holdout half unless told otherwise,
# recorded with test_set 'gold:<split>' and `passed` against the bar; it never opens or closes a gate.
#   etl/build/loc_gate_eval.sh gold <method> [holdout|dev|all]
set -euo pipefail
if [[ "${1:-}" == gold ]]; then
  [[ $# -ge 2 ]] || { sed -n 2,18p "$0"; exit 2; }
  cd "$(dirname "$0")/../.."
  split="${3:-holdout}"
  # Only the holdout half is recorded: rules are tuned on dev (a recorded dev row could open a gate).
  if [[ "$split" == holdout ]]; then exec pnpm -s loc:eval --gold --method "$2" --split holdout --record; fi
  exec pnpm -s loc:eval --gold --method "$2" --split "$split"
fi
[[ $# -ge 5 ]] || { sed -n 2,18p "$0"; exit 2; }
METHOD="$1"; TEST_SET="$2"; N_EVAL="$3"; N_HIT="$4"; NOTE="$5"; DETAIL="${6:-{\}}"
[[ "$N_EVAL" =~ ^[0-9]+$ && "$N_HIT" =~ ^[0-9]+$ ]] || { echo "n_eval and n_hit must be whole numbers" >&2; exit 2; }
BUILD_REF="$(git -C "$(dirname "$0")" rev-parse --short HEAD 2>/dev/null || echo unknown)"
docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d deshmap \
  -v method="$METHOD" -v test_set="$TEST_SET" -v n_eval="$N_EVAL" -v n_hit="$N_HIT" -v note="$NOTE" \
  -v detail="$DETAIL" -v build_ref="$BUILD_REF" <<'SQL'
begin;
with g as (
  select method, threshold, coalesce((threshold ->> 'precision')::numeric, (threshold ->> 'parser_precision')::numeric) as bar,
         (threshold ->> 'n_min')::int as n_min, (threshold ->> 'typed_conflict_max')::numeric as conflict_max,
         (threshold ->> 'wilson_lo_min')::numeric as wilson_min
    from app.loc_gate where method = :'method'
), m as (
  select :'n_eval'::int as n_eval, :'n_hit'::int as n_hit, :'n_hit'::float8 / nullif(:'n_eval'::int, 0) as p
)
insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, precision, wilson_lo, passed, build_ref, detail, note)
select g.method, :'test_set', m.n_eval, m.n_hit,
       round(m.n_hit::numeric / nullif(m.n_eval, 0), 5),
       -- Wilson score lower bound, 95%
       round(((m.p + 1.96 ^ 2 / (2 * m.n_eval) - 1.96 * sqrt(m.p * (1 - m.p) / m.n_eval + 1.96 ^ 2 / (4 * m.n_eval ^ 2)))
              / (1 + 1.96 ^ 2 / m.n_eval))::numeric, 5),
       g.bar is not null and m.n_eval > 0 and m.n_hit::numeric / m.n_eval >= g.bar and m.n_eval >= coalesce(g.n_min, 0)
         and (g.conflict_max is null or coalesce((:'detail'::jsonb ->> 'typed_conflict')::numeric <= g.conflict_max, false))
         -- (the same Wilson bound as above, when the threshold names one: card RD1's gates)
         and (g.wilson_min is null
              or (m.p + 1.96 ^ 2 / (2 * m.n_eval) - 1.96 * sqrt(m.p * (1 - m.p) / m.n_eval + 1.96 ^ 2 / (4 * m.n_eval ^ 2)))
                 / (1 + 1.96 ^ 2 / m.n_eval) >= g.wilson_min),
       :'build_ref', :'detail'::jsonb, :'note'
  from g, m
returning eval_id, passed \gset
update app.loc_gate set enabled = :'passed'::bool, last_eval_id = :eval_id, changed_by = 'etl/build/loc_gate_eval.sh',
                        note = left(:'note', 500)
 where method = :'method';
select g.method, g.enabled, e.test_set, e.n_eval, e.n_hit, e.precision, e.wilson_lo, e.passed
  from app.loc_gate g join app.loc_gate_eval e on e.eval_id = g.last_eval_id where g.method = :'method';
commit;
SQL
