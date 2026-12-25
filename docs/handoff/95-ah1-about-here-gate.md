# 95 · AH1: the "about here" gate, the list rule, the read bar

Card AH1 of `docs/specs/about-here/PLAN.md` (spec: `docs/specs/about-here/SPEC.md`, owner's ruling of
25 Dec 2026). Branch `ah1-about-gate` from `origin/main` 1f9a3fd. Builder session, 25 Dec 2026.

## What was built

- **`db/migrations/312_agent_site_about_gate.sql`**: the gate `agent_site_about`, method 7, created
  **closed**. Threshold:
  `{"test":"hand_read_200","precision":0.95,"n_min":200,"wilson_lo":0.92,"stratum_n_min":30,"stratum_wrong_max":2,"lists":["nsdi","osm","dghs_loc"]}`.
  312 was the next free number (300-311 and 349 exist; `r2-refresh-from-step` adds none).
  `stratum_n_min` is not in the PLAN's SQL: it is the pre-registered floor of 30 per list
  (SPEC section 9, decision D4), so it is judged rather than only written in the sample tool.
- **`etl.about_list_ok(source_id text, ext_ids jsonb, lists jsonb)`** (`etl/build/00_rules.sql`, after
  `hint_source_ok`): true only for `nsdi`, `osm`, `dghs_loc`, each only when named in `lists`; never
  `deshmap_pin` or `lged_edu` (nor any other source) whatever `lists` says; an OSM point whose
  `source`/`source_name` tag holds `lged` anywhere is refused, as step 37 reads it (fail closed); a
  null or non-array `lists` allows nothing. An OSM point copied from the Survey of Bangladesh stays
  OSM here (unlike `etl.m3_point_list`, which counts it as NSDI for the two-list rule): it is shown
  under OSM's licence and name, and a marker claims one list only.
- **`etl.near_place_centre(pt geometry, centres regclass)`**: within 0.0003 degrees (about 30 m, step
  30's `point_on_place_centre` test) of any point in `centres.c`. The build passes
  `'bld.place_centre'`; plpgsql with dynamic SQL so the rules load without `bld` existing (the
  nightly loads 00_rules.sql before any step). A null point counts as on a centre (fail closed). The
  centre table is an argument, not a default, because a regclass default would be resolved at create.
- **22 cases in `etl/build/test_rules.sql`**: `about_list_ok` for each list, DGHS and NSDI left out of
  `lists`, the two never-lists (also when listed), LGED-tagged OSM (`source` and `source_name`),
  SoB-tagged OSM, two name-only lists, null / non-array `lists`, null source; `near_place_centre` at
  0, 10 m and 50 m (east and north) of a made-up centre at (0, 0), and a null point.
- **`etl/build/loc_gate_eval.sh`**: when a threshold names `stratum_wrong_max` or `stratum_n_min`, it
  also judges `detail.strata` (`{"nsdi":{"n":140,"wrong":1},…}`): every list's wrong ≤
  `stratum_wrong_max`, n ≥ `stratum_n_min`, the lists exactly the threshold's `lists`, the n adding up
  to `n_eval` and the wrong to `n_eval - n_hit`; counts must be whole JSON numbers. Missing,
  malformed or inconsistent strata fail. Thresholds without those keys are judged exactly as before.
  New: `LOC_GATE_DB` (default `deshmap`; only `deshmap` or `deshmap_test*` accepted) and
  `LOC_GATE_ROLLBACK=1` (judge and print, then roll back: a dry run the orchestrator can use too).
- **`etl/build/loc_gate_eval.test.sh`** (new): makes a throwaway `deshmap_test_*` database, applies the
  migrations of the tree, and runs 45 checks; drops the database on exit. Needs the settings file
  (`DATABASE_URL`).
- Docs: LOCATE "Gates" gains the `agent_site_about` row; ARCHITECTURE "Migrations" gains 312. Nothing
  else (the rest is AH9's, SPEC section 15).

## What was measured

`etl/build/loc_gate_eval.test.sh deshmap_test_ah1_gate`: **45 of 45 passed**. The gate row as
created: closed, method 7, no eval; the guard refused `enabled = true` with no eval and again after a
failing eval. Recorded calls: 194/200 (2/2/2 wrong) opened it; 195/200 with OSM 3 wrong closed it.

The new gate's bar (rolled back, nothing recorded):

| n_hit / n_eval | strata (n/wrong) nsdi · osm · dghs_loc | gate |
|---|---|---|
| 200/200 | 140/0 · 30/0 · 30/0 | open |
| 194/200 | 140/2 · 30/2 · 30/2 | open |
| 294/300 | 240/2 · 30/2 · 30/2 | open |
| 195/200 | 140/1 · **30/3** · 30/1 | closed (one list over 2 wrong, total above 192) |
| 196/200 | 140/1 · 30/0 · **30/3** | closed (same, DGHS) |
| 192/200 | **140/4** · 30/2 · 30/2 | closed |
| 191/200 | 140/5 · 30/2 · 30/2 | closed |
| 194/200 | none | closed |
| 196/200 | 170/2 · 30/2 · (DGHS missing) | closed |
| 194/200 | 141/2 · **29**/2 · 30/2 | closed (floor) |
| 194/200 | 100/2 · 30/2 · 30/2 (160 ≠ 200) | closed |
| 196/200 | 140/2 · 30/2 · 30/2 (6 wrong ≠ 4) | closed |
| 199/199 | 139/0 · 30/0 · 30/0 | closed (n_min 200) |
| 194/200 | + a `lged_edu` stratum | closed |
| 200/200 | a count as text / no wrong / strata an array | closed |
| lists set to nsdi, osm: 196/200 | 170/2 · 30/2 | open |
| lists set to nsdi, osm: 194/200 | 140/2 · 30/2 · 30/2 | closed (DGHS stratum not in lists) |

With three lists and at most 2 wrong each, the per-list rule allows at most 6 wrong in 200, so in
practice the read must reach 194 of 200; the Wilson bar (192) binds only if a list is dropped.

**Existing gates judged as before.** The `origin/main` script (only its database name and `commit`
patched to a throwaway database and `rollback`) and the new script, on the same 28 rolled-back calls
in a migrated throwaway database: identical `precision`, `wilson_lo` and `passed` for all 25 calls on
`agent_site` (incl. strata in the detail, ignored), `gazetteer_b`, `lgcrrp_scheme`,
`road_code_derived`, `road_named_uncoded`, `compound` (with, above and without `typed_conflict`),
`purchase`, `typed_coords` (`parser_precision`), `road_named`, `gazetteer_a`, `rhd_package`. The only
differences were on `agent_site_about`: the old script would have **opened** it at 195/200 with OSM 3
wrong and at 192/200 with no strata at all; the new one closes it. Script and output in the
session's scratch folder (`compare.sh`).

Rules: `etl/build/test_rules.sql` loaded and passed the way build.sh loads it (00_rules.sql,
loc_agent_rules.sql, hooks, test_rules.sql) in a throwaway database with live's `src`, `gz`, `pub`
schema definitions (no rows) and `etl/places/dm_norm.sql`: 16 stage cases, 1,163 other cases, all
pass. A mutation run (the `lists` test and the 30 m distance broken) failed 6 of the new cases.

`pnpm typecheck`, `pnpm lint`, `pnpm test` (155 files, 1,805 tests): pass. No TypeScript changed.

Note for the next card using the orchestrator's `rules_scratch.sh` helper: on an empty database it
fails before test_rules.sql finishes (no `fuzzystrmatch`/`pg_trgm`/`unaccent`, no `dm_norm`, no `src`
tables for `fill_tender_office`). The copy used here adds the extensions, loads
`etl/places/dm_norm.sql` and copies the `src`, `gz`, `pub` schema definitions from live with
`pg_dump -s` (read-only).

## Review round (one, optional items)

The review was SHIP with no must-fix; five optional items were done:
- `loc_gate_eval.sh` says on stderr "ROLLED BACK: nothing recorded (database …)" for a rolled-back
  call and "recorded in <db>, not live" for a call recorded outside `deshmap`, so a variable left
  exported cannot pass for a live recording;
- the `gold` branch (which records through `DATABASE_URL`) is refused while `LOC_GATE_DB` or
  `LOC_GATE_ROLLBACK` is set, and the usage text now prints its last line (`sed -n 2,29p`);
- `"lists": []` no longer collapses to null and switches the strata-key check off: named lists, even
  empty, fix the keys, so `[]` allows no stratum;
- LOCATE's gate row says "in practice 194 of 200 while three lists draw";
- `loc_gate_eval.test.sh` gained 9 checks (54 in all): bad `LOC_GATE_DB` names and
  `LOC_GATE_ROLLBACK` values refused, `gold` refused under either variable (pointed at the test
  database in case it ran), both stderr lines, `lists: []`.

Re-proved: the 28 old-vs-new calls again identical on every existing gate (25 calls), the only
differences the two intended `agent_site_about` closings.

## Not verified

- Migration 312 is not applied to `deshmap` (not this card's job; section 6b of the PLAN). It was
  applied only to throwaway databases, all dropped.
- `etl.about_list_ok` and `etl.near_place_centre` are not called by any step yet (AH2).
- Tests were written in the same pass as the functions, not strictly before; the mutation run is the
  evidence that the cases bite.

## What the next cards can rely on

- **AH2**: `etl.about_list_ok(f.source_id, f.ext_ids, (select threshold -> 'lists' from app.loc_gate
  where method = 'agent_site_about'))` is rule 2 (including the LGED-tagged OSM refusal);
  `not etl.near_place_centre(f.pt, 'bld.place_centre')` is rule 4. The gate row exists after
  `pnpm db:migrate`; `coalesce((select enabled from app.loc_gate where method = 'agent_site_about'),
  false)` is the switch for writing `pub_next.work_about`.
- **AH2, two notes from the review (not built here):** check that `bld.place_centre` has rows before
  relying on `etl.near_place_centre`: an empty table lets every point through (fail open), so step 65
  should stop when it is empty. And for the set query over all would-draw rows, an inline
  `not exists (select 1 from bld.place_centre c where st_dwithin(f.pt, c.c, 0.0003))` was, by the review's measure, about
  four times faster than calling the function per row; the function stays the tested statement of
  the rule.
- **AH4**: record a read with
  `etl/build/loc_gate_eval.sh agent_site_about hand_read_200 <n> <right> "<note>" '{"strata":{"nsdi":{"n":…,"wrong":…},"osm":{…},"dghs_loc":{…}}}'`;
  the strata keys must be exactly the gate's `lists` and add up to the totals. `LOC_GATE_ROLLBACK=1`
  gives a dry run; `LOC_GATE_DB=deshmap_test_…` points it at a test database.
- **AH5**: nothing from this card beyond the gate row (the switch and tile are AH5's).
- Dropping DGHS (D1) is an update of the threshold's `lists` by a new migration; the gate script and
  the list rule both follow it.
