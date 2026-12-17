# 45 — PH: "the title names this place", a hint on the work page, not a pin

Brief: `~/records/deshmap-round2/cards/place-hint.md`. Owner's go-ahead 17 Dec 2026 (option "A": show
the place, no AI cost). Branch `place-hint` from main (12f3afc). No reader session, no gate switched
on, nothing written to `app.loc_answer`, no swap, no deploy.

## What was built

- **Step 51** (`etl/build/51_place_hint.sql`, new) writes `pub_next.place_hint` from the items step 50
  keeps (current works): per institution the title names, the best three places by name (`rank`,
  from step 36's name score), `n_places` (how many share the name, 1-8), and only what the page shows:
  phrase, name (and `name_bn` from `gz.feature`), kind, union and upazila words, the source's licence,
  `geom` and `other_work`. **Why a table in its own step, not a query on `loc_candidate`:** the payload
  holds the readers' facts (scores, descriptions, office words) and the page must not read them; a
  table of shown columns keeps the allow-list visible, and a step of its own can be run and checked
  alone (it needs only step 50). Points: a source without a coordinate gate (OpenStreetMap) or with
  its gate on (`gazetteer_lged_coords`, off: LGED places get none); never for `deshmap_pin`, which gets
  the anchor of the work whose pin it is (`other_work`).
- **Read** `src/lib/data/place-hints.ts`: one keyed, parameterised read per work page; no table yet
  (before the first nightly with step 51) gives no hint. `DESHMAP_HINT_TABLE=pub_next.place_hint` is
  the only other allowed table (dev server / e2e before a swap).
- **Rule** `src/lib/loc/hint.ts`: grouping by part, best name first, 1 place / 2-3 places / more than 3
  (count only, no list, nothing drawable), link-only for other works' pins, `?place=` lookup (a stale
  id gives nothing).
- **Page** `src/components/work/PlaceHint.tsx` under the mini-map; `MiniMap` draws the chosen place as
  a 14 px hollow ink diamond with its name (`mark`, placed by `markAt` from the drawing's `fit`; outside
  the small map: said, not drawn) and the OpenStreetMap credit under the caption. The work's shading,
  badge and geometry never change; the hint is hidden for a work with its own pin or line.
  Story sheet: one line linking to the work page (`PlaceHintLine`). Words in `loc.hint.*` (bn, en).
- **"Know where the work is? Show us"** links to the existing pin contribution (`?add=pin`) unchanged:
  moderated, invisible until approved. No new flow.
- Docs: LOCATE (tier C row, "Shown as a hint, not placed"), DESIGN "The place hint".

## Counts (pub_next build of 17 Dec, step 51 run alone against it)

| source | works | places (rank ≤ 3) | drawn on request | linked to a work | held |
|---|---|---|---|---|---|
| OpenStreetMap | 1,901 | 2,458 | 2,458 have a point | — | — |
| LGED survey | 695 | 1,103 | 0 (named only, gate off) | — | 1,103 points held |
| DeshMap pins | 250 | 307 | 0 | 307 | — |
| **works with a hint** | **2,746** | | | | |

Parts with more than 3 places (count only): 303 rows (osm 176, lged 115, pin 12).
`pub.place_hint` does not exist until the next successful nightly build and swap; until then the live
pages show no hint (tested: no error).

## Tests

- Unit: `src/lib/loc/hint.test.ts` (11) and `markAt` in `minimap.test.ts` (2 new); `pnpm test`
  1176 passed (110 files).
- Integration: `src/lib/data/place-hints.int.test.ts` (3: table allow-list, missing table on the test
  database, shown columns only / no LGED or pin points / pins link / OSM points in Bangladesh, on
  `pub_next.place_hint` until `pub.place_hint` exists); `pnpm test:int` 151 passed (27 files).
- E2E `e2e/place-hint.spec.ts` with `DESHMAP_HINT_TABLE=pub_next.place_hint E2E_PORT=3247`: phone
  360×740 bn and desktop en open a work with one OpenStreetMap place, show it, check the mark, the
  unchanged precision and no pin, the credit, and that a stale `?place=` draws nothing; desktop en
  checks an LGED place is named with no show link. 3 passed, 1 skipped (LGED on phone, by design).
  Screenshots (not committed): `e2e/screenshots/place-hint-phone-bn.png`, `place-hint-desktop-en.png`.
- `pnpm typecheck`, `pnpm lint` clean.

## Fix round (review of 17 Dec)

- A: `n_places` and `rank` are counted after the join to `gz.feature`, so "one of these N" always
  matches the list (and `placeHints` trusts the rows when fewer came than promised); unit and int tests.
  On this build nothing changed (no feature was missing).
- B: an OpenStreetMap feature whose source tag says LGED (as step 36 counts it) takes the LGED gate:
  no point while `gazetteer_lged_coords` is off. On this build it moves 0 places (4 such features in
  all of `gz`, none among the hints).
- D: a work with no mini-map says nothing about drawing ("Outside this small map" only with a map).
- C (left as is): the gate is read when step 51 runs; switching `gazetteer_lged_coords` on or off takes
  effect at the next nightly build, not at once.

## Left

- The hint names a place with a similar name, not the same one: weak matches (`s_name` 0.6-0.7, 940
  items) read "may be it" like strong ones. A floor on the name score is a one-line change in step 51.
- Union and upazila words come from the item's English payload, also on the Bangla page.
- `reconcile.ts` has no check for `place_hint` yet (e.g. no LGED point while the gate is off).
