# 106 · AH4b: the reader sees the other candidates; a stricter sheet

Card AH4b, a follow-up to AH4 (handoff 98). Branch `ah4b-read-sheet` from `origin/main` 7826da9.
Builder session, 25 Dec 2026. **No sample has been drawn.** These changes were made before the first
draw, after which the sheet and the sample's fields are frozen.

## What changed

The lead's rulings A–F on the four weaknesses the reader-supplying session found (SPEC section 9
records them in one paragraph):

- **A. `others` on each line** (`otherCandidates`, `src/lib/loc/about-read.ts`). These are the item's
  other payload candidates, without the drawn one. Each shows only `names, kind, village, union, upazila,
  list` (list = the candidate's `source_title`, as for `institution`). They are sorted by names, then
  union; kind, village, upazila and list only break full ties. `[]` when there was no other.
  Over 12 (`OTHERS_MAX`), the 12 kept are those with the highest **name likeness** to the drawn
  institution. Likeness is the Dice coefficient of character pairs, counted with repeats, after NFC,
  small letters, and every run of other than letters, marks and digits turned into one space. The best
  pair over both lists of names counts, and ties keep the name order. `others_more` (the count left out)
  is present only when something was cut. The kept 12 are shown in name order, so the cut says nothing.
- **B–E, G.** READ-SHEET.md: `others` in the field list, question 1 now about the title, description or
  location words, and a "How to judge" part (places, the same name, the others). SPEC section 9 has
  question 1's new words (the sheet test still compares the two word for word), `others` in "Each item
  shows", and the rulings paragraph with the limit that remains: the readers judge from texts and list
  entries, not from the ground.
- **F. Exclusion by work** (`worksOf`, `excludeFileTests`). An exclude file now also leaves out every
  marker of a work any of whose records it names, whatever the part. It also drops every part of a listed
  record, even one that pub does not know. The work is found by one new read-only query in the
  sample's snapshot: `select record_id, work_id::text from pub.record where record_id = any($1)`. It is
  needed because the candidates' anchors know only the records that are candidates now. The run now
  prints `by item X; by work Y more` for each file and for all files together, and `left to draw from,
  after every exclusion: … (dghs_loc …, nsdi …, osm …)`.
- Unchanged: seeds, seeded order, 200 / floor 30, the several-institutions sentence, the two blind
  files, the score rules, the half-file rule. The audit and earlier-sample exclusions are as AH4 built
  them (ruling F names only the exclude files).

## Tests

- `about-read.test.ts`: 58 tests. New tests cover the following. The drawn candidate is left out. A line
  carries no id, distance, score or position: the test scans the JSON for every feature id and its
  suffix, for the candidate keys a reader must not see, for invented `lat`/`lon`/`geom` fields and for
  their numbers. The order is the same for any payload order and any drawn candidate. The cap is 12
  plus `others_more`, with none at exactly 12. `nameLikeness` has its own test, as does exclusion by
  work through pub.record and through anchors. The sheet test also checks the `others` field and "How
  to judge". **Changed:** the exact-shape test of a line now includes `others`.
- `about-read.int.test.ts` (its own throwaway database, made and dropped): it has a mock `pub.record`,
  and the exclude file has a non-candidate second record of a work (AC-81), which is left out by work.
  **Changed:** the counts printed for the file (64 lines, 62 left out), the unmatched file, and the
  line's keys (with `others`).
- Runs: typecheck and lint clean. `vitest run src/lib/auth` without the settings: 167 passed. With
  the settings and auth excluded: 1764 passed (150 files). `pnpm test:int -- <file>` ran the whole
  integration suite, 390 tests in 46 files, all passed.

## Not checked

- No real try. Live has neither `bld.about_would` nor the `agent_site_about` gate row yet, so no rows
  could be tried, even with a throwaway seed. How many items have more than 12 others, and how often a
  name in `others` holds a coordinate-like number, are not known. Such a number makes the item
  NotShowable, so the next item is drawn (the AH4 rule, now over the whole line with `others`).
- `pub.record` holding every exclude-file record is assumed. Records it does not know still drop every
  part of that record, but not other records of their work.
- An entry of the same institution from another list shows in `others`. Ruling G (the lead, 25 Dec,
  before any draw) settles it in "How to judge". Another list with the same name and kind in the same
  union or village means the same institution listed twice, not a rival. Both sides carry the list's
  name under `list`, and the sheet says so. How often G applies in real items is not known.
