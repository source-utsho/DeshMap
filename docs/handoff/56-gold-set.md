# 56 — Card K5: a gold set of works whose true place is known

Branch `k5-gold-set`, from `main` 61e4d83. Migration 303 applied on `deshmap` and `deshmap_test`;
538 rows written to the live `app.loc_gold`; eight measurements recorded (four superseded) in `app.loc_gate_eval`
(`gold:holdout`). No gate opened or closed (`app.loc_gate` compared before and after), no `pub`
step, no screen, no warehouse read. Gold coordinates and the walk sheet are only in the database and
the card's scratch folder; the repository holds no coordinates.

## What was built

- **`db/migrations/303_loc_gold.sql`**: `app.loc_gold` (record_id, asset_class, geom point or LGED
  line, tolerance_m, basis, sources, checked_by rule/reader/field, seed, split dev/holdout, note).
  It is the first `app` table with a geometry, so it runs `create extension if not exists postgis`:
  `deshmap_test` had none, and the integration tests migrate it. (The first apply on `deshmap`, a
  few minutes earlier and before that line existed, was undone on the empty table and re-applied;
  the file in the branch is the one applied on both.)
- **`src/lib/loc/gold.ts`** (+ tests): `goldClass` (stratum from work type, else the title's asset
  word), `kindFits`, `titleNamesInstitution` (the title names the feature as an institution of the
  class: its core followed within three words by a class word), `goldRank`, `goldSplit` (seeded,
  half of each class), `scoreGold`, `parseHomePoint`, `walkMode`.
- **`scripts/loc-gold.ts`** (`pnpm loc:gold`): `propose` (proposals and a reader sheet, to scratch),
  `insert` (typed basis first, then road, then reader rows a reader accepted; `--per-class`,
  `--total` top-up from the abundant class), `sheet` (the field walk sheet, to scratch).
- **`scripts/loc-eval.ts --gold [--method m] [--split holdout|dev|all] [--record]`** and
  **`etl/build/loc_gate_eval.sh gold <method> [split]`**: share placed within tolerance, Wilson lower
  bound, recall, median error, by class and basis; recorded as `gold:<split>` with `passed` against
  the gate's bar; never touches `app.loc_gate`.
- docs/LOCATE.md "Gates" → "The gold set" (bases, the **hold-out rule**, what it cannot measure);
  docs/ARCHITECTURE.md migrations row and the round-2 files row.

**Hold-out rule.** Gates are measured on `split = 'holdout'` only. Rule-tuning cards (K2, K4,
K6–K8) may look at `dev` only and never read or quote holdout rows.

## The rows

| class | typed_and_feature | road_id_and_name | reader | total | holdout |
|---|---|---|---|---|---|
| road | | 334 | | 334 | 167 |
| education | 10 | | 54 | 64 | 33 |
| religious | 45 | | 10 | 55 | 28 |
| market | | | 35 | 35 | 18 |
| health | | | 19 | 19 | 10 |
| government | | | 17 | 17 | 9 |
| other | 10 | | | 10 | 5 |
| water | | | 4 | 4 | 3 |
| bridge | | | | 0 | 0 |
| embankment | | | | 0 | 0 |

Why classes fell short of 40:
- **Typed basis is small (65)**: almost every typed pin is a mosque work, and most school matches
  within 150 m were a village's name, not the school's (rejected).
- **Bridge 0**: the crossing features' names are generic ("Bridge", "Box Culvert"), a road's name or
  the upazila's; bridge works are at a chainage on a road, not at a named feature. Needs the LGED
  bridge list or field checks.
- **Embankment 0**: the only fitting features are rivers, whose stored point is not the site of a
  chainage work on a 100 km embankment. Needs BWDB chainage lines.
- **Health, government, water, other**: after the generic-name and institution-phrase filters, the
  reader accepted only lines where exactly one feature is the institution the title names, and at
  most two works per feature. Water works are mostly lists of toilets and drains at several places.
- Reader lines read: about 530 (the first 80 per class by rank, plus up to two per feature in a
  city corporation); 139 accepted.

## Measurements (holdout, recorded; none passes, no gate changed)

| method | eval | placed / holdout 273 | right | precision | Wilson lower | median | bar |
|---|---|---|---|---|---|---|---|
| `typed_coords` | 16 | 0 | 0 | – | – | – | not met (nothing placed) |
| `road_named` | 17 | 0 | 0 | – | – | – | not met (nothing placed) |
| `gazetteer_a` | 18 | 30 | 29 | 96.7% | 83.3% | 0 m | not met (n < 300, < 97%, lower < 95%) |
| `gazetteer_b` | 19 | 1 | 1 | 100% | 20.7% | 0 m | not met (n < 300) |

On all 538 rows (not recorded): `typed_coords` 3/3 (all dev, circular), `gazetteer_a` 51/52 (98.1%,
lower 89.9%; market 17/17, education 5/5, health 4/5: the miss is a hospital point 170 m from the
gold one), `gazetteer_b` 4/4. Evals 12–15 are the same four on the first 500 rows (before the
38 city-corporation reader rows), superseded by 16–19.

## Circularity: read before trusting a number

- `typed_coords` on `typed_and_feature` rows agrees by construction (the pin is part of the truth),
  and most typed gold pins are the warehouse's GPS (`method` null), not the typed-text parser.
- `road_named` places none: every road gold work is drawn by its cited ID (`basis = 'mapped'`), and
  its name agreement is the name rule itself, so a back-test with the line hidden would score 100%
  by construction. `road_named` needs reader- or field-checked road rows.
- `reader` rows use the gazetteer's unique-feature idea: a gazetteer score on them is an upper
  bound. Typed gold works are not in the gazetteer's production rows (`bld.m3_judged` holds unplaced
  works only, 21 Dec build); a `LOC_EVAL=1` build would add the back-test on them.

## The walk sheet (scratch only)

`walk-sheet.tsv` in the card's scratch folder: 100 gold works and 30 tier C candidates ("is the
candidate the real site?"), for the owner's walk area (kept outside the repo): 16 on foot (7 gold,
9 tier C), the rest by satellite, the city ones first; a Maps link and empty answer columns per row.
Answers go back as `checked_by = 'field'` (a new insert path is not built yet).

## Tests

`pnpm typecheck`; `pnpm vitest run src/lib/loc/gold.test.ts src/lib/loc/eval.test.ts` (23 pass);
eslint on the touched files; `bash -n etl/build/loc_gate_eval.sh`.

## Open

- Bridge and embankment classes need another source (LGED bridge list, BWDB chainage) or the walk.
- Field answers: a `loc:gold field --answers <tsv>` path that writes `checked_by = 'field'` rows and
  marks rejected rows (a note, then delete), not built.
- A `LOC_EVAL=1` build, then re-run the gazetteer gold evals on typed gold works.
- `road_named` needs a non-circular road gold (reader-read named links).
