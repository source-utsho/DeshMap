# 60 — Card K2: NSDI points in the gazetteer, the two-list pin rule, the gold re-base

Branch `k2-nsdi-two-list`, from `main` f16c732. Nothing applied to the live database: no migration,
no `gz/run.sh`, no build, no gold write. Everything was dry-run in private schemas (`k2_gzn`,
`k2_etl`, `k2_bld`, `k2_pub`, `k2_app`, dropped afterwards) over the live `pub` and `gz`. The
warehouse was read once (the NSDI export, read-only command). The repository holds no coordinates.

## What was built

- **Gazetteer source `nsdi`** (`etl/gz/export.sh`, `load.sql`, new `kind_rules.sql` and
  `test_kind_rules.sql`, `build_feature.sql`, `check.sql`, `run.sh`): the Survey of Bangladesh NSDI
  named points (warehouse `nsdi_point`) of the kinds a works title names; `remarks` left out; rows
  whose type or name is election-related left out (54; `gz_next.nsdi_election`: election,
  electoral, নির্বাচন, ইলেকশন, voter, polling centre, ভোটকেন্দ্র; no bare "elect"). Licence `nsdi-none`, not publishable, no
  coordinate gate (drawn on the site with credit, never in the bulk file or the API).
  `kind_rules.sql` lives in `gz_next`, not `etl`, so the hourly update's rules fingerprint is
  untouched. `build_feature.sql` now builds the point index before the duplicate-point step and runs
  it and the pairs step with nested loops only (with NSDI the planner chose a hash join on the source
  that compared every pair and did not finish).
- **The two-list rule** (`etl.m3_point_list` in `00_rules.sql` + cases; `36_locate.sql`): see
  docs/LOCATE.md "The two-list rule". Pins only for tier A/B with a witness on a second list within
  150 m; one-list A/B become reader items and so hints. `how.lists`, `how.second`.
- **Checks** (`etl/check/reconcile.ts`): matched pins without two lists within 150 m = 0; matched
  pins on an LGED-survey point = 0 (was: allowed while the LGED gate was on).
- **Licence** `nsdi-none` in `UNPUBLISHABLE_LICENCES` (`src/lib/loc/licence.ts`, test). Work page:
  `placeCredit` (`src/lib/loc/hint.ts`, test) credits OpenStreetMap and/or the Survey of Bangladesh
  under a hint; `loc.hint.nsdi` in bn and en; the "how this was placed" line names both lists
  (`src/lib/loc/how.ts`, test). Data page sources list: NSDI with "no reuse licence stated".
- **Gold** (`db/migrations/305_loc_gold_unusable.sql`, `scripts/loc-gold.ts rebase`,
  `scripts/loc-eval.ts`): `app.loc_gold.unusable`; `rebase` moves LGED-based rows to the one OSM /
  NSDI point the gold rules find, else sets them aside; gold placing features are OSM and NSDI only;
  `loc:eval` skips unusable rows, takes `LOC_BLD_SCHEMA` / `LOC_GOLD_SCHEMA` for dry runs and refuses
  `--record` unless the gold schema is `app`.
- docs: DATA.md (allow-list for NSDI, the rule, the checks), LOCATE.md (gazetteer `nsdi`, the
  two-list rule with the numbers, tiers note, gold re-base, licences), ARCHITECTURE.md (migration
  305, `kind_rules.sql`).

## Measured (dry run, 23–24 Dec 2026)

- Gazetteer: NSDI 136,899 features (education 97,933, market 15,179, health 12,437, council 10,257,
  other 1,093); 9,603 generic names. Clusters with two or more sources 4,105 (NSDI + OSM 3,189).
- Method 3: accepted 2,083 works (3,810 records), 1,396 with no pin or line today; every pair
  OSM + NSDI, median 38 m apart. One-list A/B (hints only): up to 30,518 works (A 27,074 + B 3,444). Detail by kind and stage:
  docs/LOCATE.md.
- Hand read, 100 accepted pins: 99 right; 1 wrong (a numbered list written without spaces read as
  one market; the only such title among the accepted).
- Gold re-base: 23 rows; dev 4 moved, dev 9 + holdout 10 unusable. Gold holdout, aggregates only:
  `gazetteer_a` 15/15 (Wilson 79.6%), `gazetteer_b` 0 placed. Bars not met; gates stay off.
- Back-test on typed pins: 1 of 20,983 works reaches a two-list point (mosques, which NSDI lacks).

## After merge (the location session)

1. `pnpm db:migrate` (305) on `deshmap` and `deshmap_test`.
2. `etl/gz/run.sh` (exports NSDI read-only, runs `kind_rules.sql` and its cases itself, swaps).
3. `pnpm loc:gold rebase --out <dir>` (read), then `--apply`.
4. The build (step 36 with the rule, step 51 hints with NSDI), then
   `etl/build/loc_gate_eval.sh gold gazetteer_a` and `gazetteer_b`.
5. Read the step-51 counts: NSDI hints will add many works with an "about here" point.

## Open, for a ruling

- **Compounds (method 10)** are not method 3 and keep their one-list pins; 10,555 of 33,596 live
  compound works have an NSDI point of the same kind within 150 m. Does the two-list rule cover them?
- **DGHS coordinates** (W4, `dghs_facility_location`) are not readable by DeshMap's warehouse role;
  `dghs_loc` is ready in `etl.m3_point_list` once a grant exists.
- **DeshMap's own typed pins** are not a list (they are this database's placements). Confirm.
- Kinds left out for later: cyclone shelters (1,473), "Government Office" (5,969), polytechnics.
- **Reader batch: not worth running now.** Under the two-list rule a reader cannot turn a one-list
  match into a pin (the limit is the points, not the reading: READERS.md, reader pilot), so the
  one-list works (up to 30,518) are no reader queue. A batch becomes worth it (a) for the works
  where two lists agree but several places share the name (not unique: 2,462 works, tier C: 63),
  where a reader's pick among two-list candidates could be a pin: about 2,500 works x 2 readers x
  about 3,400 tokens = about 17 M tokens; or (b) once DGHS coordinates are a third list.
