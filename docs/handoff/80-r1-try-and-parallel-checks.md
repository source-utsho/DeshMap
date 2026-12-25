# 80 — Faster refresh, card R1: `etl/try.sh` and the checks side by side

Branch `r1-try-and-parallel-checks` from `origin/main` at `5ccda7d`, `origin/main` merged in at
`33bc681`. Nothing deployed, no migration. Live `pub`, `pub_next`, `bld` and `etl` were only read.
How both work now: docs/ARCHITECTURE.md "ETL by hand: trying one build step, the checks".

## What changed

- `etl/try.sh` (new) and `etl/lib/try-plan.ts` (+ test): one build step on `try_<tag>_pub` /
  `_bld` / `_etl`. The private etl gets this working copy's rules and the functions other steps
  define (step 36 calls 35's `etl.read_place`). The schemas are seeded with plain copies of the live
  tables the step reads or changes. The rows later steps added to a seed are taken out with their
  own deletes by method; what cannot be taken out is named with its rows. The step's tables are
  then counted against live. Takes the refresh lock or refuses (`--wait` waits).
- `etl/check/reconcile.ts`: units (a step, or one of the six parts of `placeHonesty`) run
  `DESHMAP_CHECK_POOL` at a time (default 6). Warehouse queries go through one queue, now with an
  async `spawn` instead of `spawnSync` (which blocked every unit while the warehouse answered).
  Each check's seconds go to stderr; the 15 slowest and the warehouse total are printed under the
  table.
- `etl/check/schedule.ts` (+ test): the queue, the limited runner, and the join in printed order.
- docs: ARCHITECTURE "ETL by hand"; DATA "Checks" (count and time); README sizes.

## Measured (25 Dec 2026)

**Checks.** Both runs read the same `pub` (built 24 Dec 21:29 UTC).
- Old code: 3,661 s, 202 passed. New code: 2,186 s, 202 passed. Each run held the refresh lock.
- Verdicts are identical, in the same order.
- The only lines that differ are counts the 05:35 hourly update moved between the runs (tenders,
  open tenders, site kinds, plan-only works, tender works with no office), and the random sample of
  "random records compared field by field".
- One check, "typed-coordinate pins more than 2 km outside the upazila their text names", takes
  2,138 s of the 2,186. A follow-up could rewrite that query, proving the same count; that would save
  more than any further parallelism. `START_FIRST` now starts it first; that order is not measured.

**`LOC_EVAL=1 etl/try.sh 36 --keep`** (before the later-step undo was added):
- Seeding took 92 s (`pub.record`, 68 s of it); the step itself 2,650 s. No live table changed.
- 1,025 back-test items, `loc_backtest` 1,025.
- 38,507 non-eval site items against the nightly's 39,437. That is the finding that led to the undo:
  the seed of `bld.record_place` held the 72,676 rows that 37_compound and 37_rhd add later.
- With LOC_EVAL=1, `m3_rec` keeps the placed records too (the nightly deletes them, line 342). So
  `m3_rec`, `m3_query`, `m3_pair1` and the `rp_*` tables are larger than the nightly's, as expected.
- `m3_item_own` was 0 live and 1,024 in the trial. It was not looked into; it is probably the
  back-test's own items (1,025).
- The coordinator copied the 1,012 eligible back-test items to the readers, with hashes equal to
  live, and dropped the schemas.

## Limits

- A later step's change in place (step 38's citizen confirmation, today 0 rows because its gate is
  shut; 36's `corroborated_by` for a trial of 35), or rows it adds without its own delete (35's for
  a trial of 32), cannot be undone. `try.sh` names each one, and ends by saying its counts are not
  a build's.
- `pub.record` carries the hourly updates since the build.
- `test_work_type.sh` and `test_locate_fixtures.sh` test the live `etl`; `try.sh` does not run them.
- The undo was checked on a five-row private table (all four later-step lines right), not on a full
  step run.
