# 107 · AH2c: rules 11 and 12, no marker where a look-alike fits better or another district is named

After read 1 of the "about here" markers failed (seed `dm-about-read-1`, 25 Dec 2026: 193 of 200 right, NSDI 6
wrong of 140, OpenStreetMap 1 of 30, DGHS 0 of 30). Branch `ah2c-name-fit` from main c22b163. Builder session, 25 Dec
2026. No migration, no hash file, no change to the item payload, step 36 or step 37's `ok`.

## The seven wrong items, in general words

- **A (5).** The work's texts carry a word the list's name for the picked institution lacks (a village, a person's
  name, a pair of initials), while a look-alike of a name-only list, shown to the readers, has it. One of the five
  the other way round: the list's name carries a word more (the upazila's name) and a look-alike matches the texts
  exactly.
- **B (1).** The names differ by one letter that makes another place name; a look-alike matches the texts exactly.
- **C (1).** The record's location words name another upazila and district than the places it resolved to.

## What was built

- **Rule 11, `etl.about_alike_fits_better(payload, pick)`** (`00_rules.sql`) with helpers `etl.about_word_key`,
  `etl.about_initials`, `etl.about_keys_close` and `etl.about_words_fit` (the last two in plpgsql: as one query over
  word pairs it took 70 ms an item, now under 1 ms). `about_words_fit(q, n)` gives {words of the phrase the name
  lacks, words of the name the phrase lacks}. Refused when some look-alike (`alikes`) beats every name of the picked
  candidate: (a) fewer phrase words lacking, or (b) both lack none and the look-alike has fewer extra words (the
  coordinator's addition: the reversed case). Words are `etl.inst_core`'s, so kind, level and status words do not
  count (sheet rules D and J). Spelling does not count, the same way on both sides: consonant skeleton without h, one
  consonant more or less (keys of three or more), two words written as one or one as two, a word of the name that
  begins with the phrase's word (four letters or more), a run of initials as one word, the usual spellings of the four
  directions and "middle"; titles before a person's name and a kind word the phrase puts first never count; in the
  name, misspelt kind words `inst_core` keeps (Grils, Dakil, Schul …) and Woman, Mohila, Dak. never count as extra. One
  consonant for another counts (pattern B). Reads only the payload. A pick missing from the candidates is refused
  (fail closed); no look-alike, no refusal.
- **Rule 12, `etl.about_district_elsewhere(found, districts, district_id, own_names)`** with
  `etl.about_names_found(text, names)`. In `about_rows`: the district names are `pub_next.place_alias` at tier
  district, of one district only, four letters or more (as step 60's `bld.district_word`, without its one-word limit);
  the item's location words are matched as whole words after `dm_norm`; refused when one or more are named and none is
  the marker's district. A name that is also one of the work's own unions' or upazilas' names (`place_alias` of
  `work_place` union_id / upazila_id at precision 3-4) does not count. The comment and SPEC call it blunt, as the
  coordinator asked.
- **`etl.about_rows`**: both refuse in `good`, like rule 6, so rule 7 still counts the pick and rule 10 takes the
  work's other parts with them. `good` now joins the item (`%1$s`) instead of a subselect; a marker with no item was
  already impossible (step 37's `ok`).
- **`etl/check/about.ts`**: the rule 11 check (unchanged label, now both halves) and a new one, "about-here markers
  whose location words name another district", which reads the names again from the schema's `place_alias` and
  `work_place`. Prints while the gate is closed, blocks once open, as the others.
- SPEC section 5 rules 11 and 12, section 9 paragraph on read 1; PLAN's table of checks.

## How it was chosen (read-only on live; read 1's 200 as a tuning set)

Rule 11, first half (from the first round):

| Formulation | read-1 wrong refused | read-1 right refused | would-draw refused | NSDI / OSM / DGHS |
|---|---|---|---|---|
| F1 look-alike has more of the phrase's words (plain skeleton) | 5 of 7 | 4 of 193 | 778 (5.1%) | 755 / 23 / 0 |
| F2 look-alike better on words lacking and words extra | 5 of 7 | 7 of 193 | 1,016 (6.6%) | 981 / 35 / 0 |
| F3 F2, other candidates as rivals too | 5 of 7 | 9 of 193 | 1,180 (7.7%) | 1,115 / 64 / 1 |
| F4 F1, other candidates as rivals too | 5 of 7 | 6 of 193 | 825 (5.4%) | 792 / 32 / 1 |
| F5 an earlier F6 + distinguishing marks (Girls, Technical …) only the look-alike shares | no more | 2 more | 80 more | not built |
| **F6 chosen: F1 with the spelling allowances above** | **5 of 7** | **0 of 193** | **339 (2.2%)** | **330 / 9 / 0** |
| F7 F6 + one consonant for another (keys of 4+) | 4 of 7 | 0 of 193 | 324 | not built: loses B |

Second round (the coordinator's two additions, conservative: one more read is allowed, at most 2 wrong a list):

| Rule | read-1 wrong refused | read-1 right refused | would-draw refused (own) | NSDI / OSM / DGHS |
|---|---|---|---|---|
| 11 (b) alone, the allowances on both sides | 1 (the reversed case) | 1 | 139 | 137 / 2 / 0 |
| 11 (b), Woman / Mohila / Dak. not extra (built) | 1 | 1 | 128 | 126 / 2 / 0 |
| **11, both halves (built)** | **6 of 7** | **1 of 193** | **467 (3.0%)** | 456 / 11 / 0 |
| 12 without the own-union/upazila exception | 1 (pattern C) | 0 | 44 | 33 / 6 / 5 |
| **12 with it (built)** | **1** | **0** | **17** | 10 / 2 / 5 |
| **11 and 12 together** | **7 of 7** | **1 of 193** | **484 (3.2%)** | 466 / 13 / 5 |

Well under the 6% stop line. The one right marker refused is a list's name with a word more (a village and a
misspelt kind word) and a look-alike without them: the price of (b). Rule 12 refuses nothing that rule 11 does. The
SQL run of rule 12 in the throwaway database matched a scratch script over the export (44 and 17). The read-1 split
is on the tuning set: read 2 is the test.

## What it does to the markers (today's `bld.about_would`, rule 10 applied)

| | markers | works | NSDI | OpenStreetMap | DGHS |
|---|---|---|---|---|---|
| before | 15,359 | 15,149 | 13,230 | 1,072 | 1,057 |
| after rule 11 (a) only (first round) | 15,017 | 14,810 | 12,897 | 1,063 | 1,057 |
| **after rules 11 and 12** | **14,872** | **14,666** | **12,761** | **1,059** | **1,052** |
| gone | 487 | 483 | 469 | 13 | 5 |

(484 refused, 3 more parts of the same works.)

## Judged by the builder from the payload texts (refused markers outside read 1)

- First round, rule 11 (a), third draw of 15: 6 rightly refused, 3 wrongly, 6 cannot tell.
- Second round, a fresh draw of 15 refused only by the new parts (12 by rule 11 (b), 3 by rule 12): **3 rightly
  refused** (two whose texts contradict each other on the district, one where the texts and the look-alike name a
  girls' school and the list's point is a high school), **9 wrongly** (the list's name adds the union's, upazila's
  or district's name: 4; a typo, other initials or a stream such as BM: 4; a division's name standing for an old district: 1),
  **3 cannot tell** (a village word before the name). The same draw before Woman / Mohila / Dak. were exempted held 4
  more wrongly refused (one college's "Woman College" against the look-alike's "Women's College"). Half (b) costs mostly right markers, as expected: read 1's one
  wrong item of that kind had its upazila's name as the extra word too, so an exception for place words would lose
  it.

Run time: rule 11 under 1 s over 15,359 markers in the throwaway database (machine load about 40). Rule 12 was not
"well under", as first written here: it took about 42 s, all of it in `etl.about_names_found` as one SQL query over
`unnest(names)` (about 2 ms a call). Card AH2d made it plpgsql with the same test, each name once: 0.85 s.

## Tests

- `test_rules.sql` through the throwaway database: 1,302 cases plus 16 stage cases, all pass (`about_words_fit` both
  counts; (b) refuses, does not refuse when the look-alike has a word more, when either lacks a phrase word, or for a
  misspelt kind word; names found as whole words; the district rule with the own district, none, the own union's
  name, no own names, no district).
- `about.int.test.ts`: 37 of 37. New works: the reversed case; a location word naming another district; another and
  the own; a district named like the work's own union; a name two districts share. The step 37 list, and the checks
  failing alone on: an item whose picked name gains a word more; an item whose location words gain another district;
  the work's union losing the name it shares with a district. Switched off in `about_rows`: rule 11 whole, 10 tests
  fail; rule 11 (b), 6; rule 12, 10; rule 12's exception, 6.
- `pnpm typecheck`, `pnpm lint`; unit tests 167 (auth, no settings) and 1,768 (the rest, with settings).

## Not done

- The real build with these rules has not run (the build lock was held), and `reconcile.ts` was not run.
- Rule 12 is blunt on purpose; a reader of named places that tells upazila, district and division names apart (and an
  old district from a new one) would be new work.

## AH2d follow-up (25 Dec 2026, branch `ah2d-about-guards` from main 0a29e2c)

No change in which markers are drawn or refused. Proof: the merged functions and the AH2d functions were each run in
the throwaway database over the same export of today's 15,359 would-draw payloads (with the live district names and
the works' own place names, exported read-only), writing rule 11 and rule 12 per marker: both runs give 467 / 17 /
484 and byte-identical outputs (one md5 for both).

- Fail closed: `etl.about_rows` stops ("rule 12 … cannot be judged") when `pub_next.place_alias` has no district name
  of one district only, as it does for an empty `bld.place_centre`; the nightly rule 12 check counts every marker bad
  when the schema has none.
- `etl.about_alike_fits_better`'s comment on an empty phrase corrected: (b) refuses it when a look-alike has fewer
  words; a rule case pins that.
- `etl.about_names_found` in plpgsql (above). SPEC section 5: rule 11's other allowances, the 22 markers they let
  through (the review's count), and that rules 11 and 12 judge the marker's own record (no work has two items today,
  checked read-only).
