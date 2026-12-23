# 57 — Card K1: draw the road a title names (method 9 becomes a line)

Branch `k1-road-named-lines`, from `main` 85ee0ef. No migration, no pub swap, no deploy, nothing
written to `pub`, `pub_next` or the warehouse. Step 52 ran on a private copy (`pub_k1`, `bld_k1`,
both dropped afterwards); the rule tests ran inside a rolled-back transaction. The three rule
functions (`etl.road_end_key`, `etl.road_ends`, `etl.road_end_names`) were loaded into the live
`etl` schema with `create or replace`, the same behaviour for `road_ends`; the nightly reloads them
from main. Scratch: `~/records/deshmap-scratch/k1-road-named-lines`.

## What changed

- **Step 52** (`etl/build/52_work_road.sql`): after the links, while gate `road_named` is on, a
  `named` link with `n_roads = 1` becomes one P2 `work_place` row: evidence and method
  `road_named`, licence `lged`, confidence `medium`. The line is the road's pieces that touch the
  work's upazila. The step skips a work in these cases, each a status counted in the log:
  - it already has a P1/P2 row;
  - it has only R1 records;
  - the road is a network;
  - no piece of the road is in the upazila;
  - no union row is near the road;
  - the gate is off.

  The row replaces that upazila's and district's P4/P5 rows. Then seq is renumbered and
  `best_precision` is set to 2. Not written to `record_place` (why: in the step).
- **`etl.road_end_names`** (00_rules.sql) gives `how.ends` in the road name's spelling; the per-part
  key moved into `etl.road_end_key` and is shared with `road_ends`. 5 new rule tests.
- **Page:** basis `named` (`BASIS_BY_EVIDENCE`, so the tiles' `bs` and the camera get it), badge
  "এই রাস্তায় — শিরোনামে রাস্তার নাম মিলিয়ে" / "On this road — matched by the road’s name in the
  title", and a `howLine` that names the ends, the road and the upazila.
- **Map:** `ROAD_WIDTHS` / `roadWidth` in data-layers.ts make named lines about two-thirds as wide
  as other lines, with the same colours and dashes. No new layer. The legend gets a thinner swatch,
  "Road named in the title".
- **MiniMap:** `roadNamed` makes the line thinner and more dashed, and adds a chip with the badge
  (`minimap-basis`).
- **reconcile.ts:** every `road_named` row has a method, licence, `how` (road_name and ends), a
  line and its road, and no other method placed the work at P1/P2. Both checks return 0 on the copy.
- **Docs:** LOCATE (method 9 table row, drawing paragraph with counts and the hand read, evidence
  and basis tables, build checks), DATA §5 and the work_place table, DESIGN (road lines).

## Measured (pub_k1, 23 Dec 2026)

22,379 drawn (217 `road_network`, 40 `road_far_from_union`).

**By stage:**

| Stage | Works |
|---|---|
| completed | 9,494 |
| completion_unpublished | 9,443 |
| planned | 1,999 |
| under_way | 995 |
| overdue | 207 |
| tender_closed | 178 |
| tender_open | 63 |

**By work type:** road 20,502, bridge_culvert 1,766, repair_maintenance 111.

**Hand read of 20 rows** (seed 0.23):

| Result | Rows |
|---|---|
| right | 13 |
| right for one item of a multi-item title | 4 |
| doubtful | 2 |
| wrong | 1 |

The wrong one counted a union name ("Salmara UP") as an end.

## Tests

- `pnpm typecheck`: passes.
- vitest: how, data-layers, components/work, map/server and i18n pass (176 tests).
- `test_rules.sql`: passes.
- e2e: a work-page case (skips until pub has `road_named` rows) and a legend check. The run result
  is in the card report.

## Review fix round (23 Dec 2026)

`etl.road_end_key` now returns '' for a part naming a union, ward or pourashava (whole words of
dm_norm's spelling; Bangla ইউপি, ইউনিয়ন, ওয়ার্ড, পৌরসভা), so `road_ends` and `road_end_names` drop it.
6 new rule cases ("Salmara U.P", Bangla, "Edwardpur" kept). Rules were loaded only into a private
schema `etl_k1` (sed of 00_rules.sql, `check_function_bodies = off`), never the live `etl`; step 52
ran twice on one fresh copy (old rules, then `etl_k1`). Named links 30,863 → 27,203; drawn 22,375 →
20,328 (2,504 dropped, 457 new). Hand read of 20 fresh: 16 right, 3 one item of several, 1 doubtful,
0 wrong; but 7 of 8 dropped were right (LGED names roads "X UP office – Y"). The union-name filter
was not added (6 of 8 such drawn rows right). Details in docs/LOCATE.md method 9.

## Open

- The admin-part rule loses right links ("X UP office – Y"); a narrower rule (keep "UP office / Parishad" parts, about 1,036 of the 2,504) is the owner's or orchestrator's call. 1a's 50-link measurement predates the rule.
- "A. i" item marks are not split.
- After the swap, the camera's near tiles show named lines as well, thinner.
