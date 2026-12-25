# 106 · AH4b: the reader sees the other candidates; a stricter sheet

Card AH4b, a follow-up to AH4 (handoff 98). Branch `ah4b-read-sheet` from `origin/main` 7826da9.
Builder session, 25 Dec 2026. **No sample has been drawn.** These changes were made before the first
draw, after which the sheet and the sample's fields are frozen.

## What changed

The lead's rulings A–H: A–F on the four weaknesses the reader-supplying session found, then G and H
and a fix round after review. All were ruled before any draw. SPEC section 9 records them in one
paragraph:

- **A. `others` on each line** (`otherCandidates`, `src/lib/loc/about-read.ts`). These are the item's
  other payload candidates, without the drawn one. Each shows only `names, kind, village, union, upazila,
  list` (list = the candidate's `source_title`, as for `institution`). They are sorted by names, then
  union; kind, village, upazila and list only break full ties. `[]` when there was no other.
  Over 12 (`OTHERS_MAX`), the 12 kept are those with the highest **name likeness** to the drawn
  institution. Likeness is the Dice coefficient of character pairs, counted with repeats, after NFC,
  small letters, and every run of other than letters, marks and digits turned into one space. The best
  pair over both lists of names counts, and ties keep the name order. `others_more` (the count left out)
  is present only when something was cut. The kept 12 are shown in name order, so the cut says nothing.
- **B–E, G.** READ-SHEET.md:
  - `others` is in the field list.
  - Question 1 now asks about the title, description or location words.
  - The several-institutions sentence now says "the work's texts", not "the work's title". Both of its
    uses changed.
  - A "How to judge" part covers places, the same name, the others and the look-alikes.
  - Places (C, reworded in the fix round): an upazila that neither `places` nor the texts name is a yes
    to question 2. So is a union that is none of the unions the texts name. An empty field on either
    side is no reason for unsure and none for yes.
  - The others: E is the general rule. G gives its clear cases: listed twice, another of several, a
    rival, anything else.
  - SPEC section 9 has the same questions block, word for word (the sheet test compares them), and
    `others` and look-alikes in "Each item shows". Its rulings paragraph keeps the limit that remains:
    the readers judge from texts and list entries, not from the ground.
- **H. `look_alikes` on each line** (`lookAlikes`). The original readers were shown the payload's
  `alikes`. Each one is now on the line as `{name, list}` only, with the list in capitals as renderItem
  showed it (`BANBEIS`, `DGHS`). They are sorted by name, then list; `[]` when there is none. The
  line's coordinate check covers them. `item.ts`, the prompt and the hashes are untouched.
- **F. Exclusion by work** (`worksOf`, `excludeFileTests`). An exclude file now also leaves out every
  marker of a work any of whose records it names, whatever the part. It also drops every part of a listed
  record, even one that pub does not know. The work is found by one new read-only query in the
  sample's snapshot: `select record_id, work_id::text from pub.record where record_id = any($1)`. It is
  needed because the candidates' anchors know only the records that are candidates now. The run now
  prints `by item X; by work Y more` for each file and for all files together. Every count of every
  rule is split by list (`N (dghs_loc …, nsdi …, osm …)`), and so is `left to draw from, after every
  exclusion`. The NotShowable skip count is printed as before.
- **Second read by work** (`sampleExcluder`, built: it is one line in the script). An earlier sample now
  leaves out every work it read. The test is by the key's work ids, and by its records and their
  anchors, in case a rebuild gives a work another id. The audit rule is as AH4 built it.
- Unchanged: the seeds, the seeded order, 200 items with a floor of 30, the two blind files, the score
  rules and the half-file rule.

## Tests

- `about-read.test.ts`: 62 tests. New tests cover the following:
  - `others`: the drawn candidate is left out.
  - A line carries no id, distance, score or position. The test scans the JSON for every feature id and
    its suffix, for the candidate keys a reader must not see, for invented `lat`/`lon`/`geom` fields
    and for their numbers.
  - The order is the same for any payload order and any drawn candidate.
  - The cap is 12, plus `others_more`; there is no `others_more` at exactly 12.
  - `nameLikeness` has its own test.
  - `look_alikes`: present, in the same order for any payload order and any drawn candidate, no id or
    position key, `[]` when there is none, and NotShowable for a coordinate in a name.
  - Exclusion by work through pub.record and through anchors.
  - An earlier sample's works: another part, another record by work id and by anchor, and a changed
    work id.
  - The sheet test checks the new field list entries and the "How to judge" cases.
  - **Changed:** the exact-shape test of a line now includes `others` and `look_alikes`.
- `about-read.int.test.ts` (its own throwaway database, made and dropped):
  - It has a mock `pub.record`, and the exclude file has a non-candidate second record of a work
    (AC-81), which is left out by work.
  - **Changed:** the counts printed, now by list; the unmatched file; the line's keys, now with
    `others` and `look_alikes`.
  - 12 tests passed (vitest with the integration config, this file only).
- Runs at the first commit: `vitest run src/lib/auth` without the settings, 167 passed. With the
  settings and auth excluded, 1764 passed. `pnpm test:int -- <file>` ran the whole integration suite,
  390 tests in 46 files, all passed. At the fix round: typecheck, lint, the about-read unit tests and the
  about-read integration test.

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
- **Draw only after a swap.** The work lookup reads `pub.record`, while the would-draw table comes
  from the build. Between a build and its swap the two can differ.
- The reviewer found that step 36 gives at most 8 candidates plus the best cluster. The 12-cap on
  `others` is therefore a safety net that does not take effect today.

## After the second review (the lead, 25 Dec, before any draw)

- The rival case said what a rival is, not what to answer: a rival is never ignored, it is weighed by
  the general rule, and 'another of several' comes before it.
- The upazila rule applies only when `places` or the texts name an upazila.
- Left as ruled: the union rule looks at the texts, not at the unions in `places` (rule 6 of the build
  already holds a marker inside the outline of the work's finest place, and list spellings of unions
  differ from the place names).
- For the reader of a result: the payload gives at most 6 look-alikes, distinct by name and list, so
  two name-only entries of one name show as one.

## Four more rules from the reader session (the lead, 25 Dec, before any draw)

- I: a union only inside the institution's own name does not by itself make question 2 yes.
- J: status words do not distinguish; level words of one stream are the same institution when the
  rest of the name and the place agree and no other entry fits as well; kinds stay different.
- K: the same-name rule holds for place names; a renamed or carved-out upazila is the same place when
  the reader is sure, otherwise unsure.
- L: a work on the institution's own ground is at the institution; a road to it, or a bank, drain or
  bridge beside it, is the landmark case.
- I and J loosen the literal words; SPEC section 9 gives the reason (what the marker promises).
- After the reviewer's check: a status-word variant counts against the institution only when it is a
  rival in `others`; in another list or among the look-alikes it is the institution listed twice
  (the name-only lists very often write "Govt.", and the payload keeps the drawn institution's own
  entry among the look-alikes).
