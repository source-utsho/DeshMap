# 107 · AH2c: rule 11, no marker where a look-alike fits the work's words better

After read 1 of the "about here" markers failed (seed `dm-about-read-1`, 25 Dec 2026: 193 of 200 right, NSDI 6
wrong of 140, OpenStreetMap 1 of 30, DGHS 0 of 30). Branch `ah2c-name-fit` from main c22b163. Builder session, 25 Dec
2026. No migration, no hash file, no change to the item payload, step 36 or step 37's `ok`.

## The seven wrong items, in general words

- **A (5).** The work's texts carry a word the list's name for the picked institution lacks (a village, a person's
  name, a pair of initials), while a look-alike of a name-only list, shown to the readers, has it. One of the five
  the other way round: the list's name carries a word more and a look-alike matches the texts exactly.
- **B (1).** The names differ by one letter that makes another place name; a look-alike matches the texts exactly.
- **C (1).** The record's location words name another upazila and district than the places it resolved to.

## What was built

- **`etl.about_alike_fits_better(payload, pick)`** (`00_rules.sql`) with three helpers, `etl.about_word_key`,
  `etl.about_initials`, `etl.about_keys_close` and `etl.about_words_missing`. Refused: some look-alike (`alikes`) has
  more of the phrase's words (`phrase.core`, as the readers were asked about it) than every name of the picked
  candidate. Words are `etl.inst_core`'s, so kind, level and status words do not count (sheet rules D and J). Spelling
  does not count: consonant skeleton without h, one consonant more or less (keys of three or more), two words written
  as one or one as two, a word of the name that begins with the phrase's word (four letters or more), a run of initials
  as one word, the usual spellings of the four directions and "middle"; a kind word the phrase puts first and a title
  before a person's name are never lacking. One consonant for another counts (pattern B). Reads only the payload.
  A pick missing from the candidates is refused (fail closed); no look-alike, no refusal.
- **`etl.about_rows`**: rule 11 refuses in `good`, like rule 6, so rule 7 still counts the pick and rule 10 takes the
  work's other parts with it. Comment block updated.
- **`etl/check/about.ts`**: "about-here markers where a look-alike fits the work's words better than the institution",
  on the marker's item; needs `loc_candidate` and the rule function (a pub checked before the next build loads the
  rules reads as "cannot be read"). Prints while the gate is closed, blocks once open, as the others.
- SPEC section 5 rule 11, section 9 paragraph on read 1; PLAN's table of checks.

## How it was chosen (read-only on live; read 1's 200 as a tuning set)

| Formulation | read-1 wrong refused | read-1 right refused | would-draw refused | NSDI / OSM / DGHS |
|---|---|---|---|---|
| F1 look-alike has more of the phrase's words (plain skeleton) | 5 of 7 | 4 of 193 | 778 (5.1%) | 755 / 23 / 0 |
| F2 look-alike better on words lacking and words extra | 5 of 7 | 7 of 193 | 1,016 (6.6%) | 981 / 35 / 0 |
| F3 F2, other candidates as rivals too | 5 of 7 | 9 of 193 | 1,180 (7.7%) | 1,115 / 64 / 1 |
| F4 F1, other candidates as rivals too | 5 of 7 | 6 of 193 | 825 (5.4%) | 792 / 32 / 1 |
| F5 an earlier F6 + distinguishing marks (Girls, Technical …) only the look-alike shares | no more | 2 more | 80 more | not built |
| **F6 chosen: F1 with the spelling allowances above** | **5 of 7** | **0 of 193** | **339 (2.2%)** | **330 / 9 / 0** |
| F7 F6 + one consonant for another (keys of 4+) | 4 of 7 | 0 of 193 | 324 | not built: loses B |

F1-F4 by a scratch script over the exported payloads with the live database's `dm_norm`, `inst_core` and skeletons;
F5-F7 by the functions themselves in a throwaway database holding the exported payloads. F2/F3 catch the "word more"
case of A and miss the initials case; the extra words are mostly typos or kind words a list's name keeps, so they cost
right markers. The 4 right markers F1 refused were spelling (directions, two words as one, a glued word); the
allowances took them back, and two draws of 15 refused markers outside read 1 showed more spelling (h, initials,
titles), also allowed for. The read-1 split is on the tuning set: read 2 is the test.

## What it does to the markers (today's `bld.about_would`, rule 10 applied)

| | markers | works | NSDI | OpenStreetMap | DGHS |
|---|---|---|---|---|---|
| before | 15,359 | 15,149 | 13,230 | 1,072 | 1,057 |
| **after** | **15,017** | **14,810** | 12,897 | 1,063 | 1,057 |
| gone | 342 | 339 | 333 | 9 | 0 |

(339 refused, 3 more parts of the same works.) A third draw of 15 refused markers outside read 1, judged by the builder
from the payload texts: 6 rightly refused, 3 wrongly (a typo in the list's name: a letter for another, a glued word),
6 cannot tell (initials swapped, one consonant for another, a place word the institution's union holds). The rule
costs some right markers to remove the pattern of read 1's wrong ones; at 2.2% that is far under the 15% line.

Run time: about 9 s over 15,359 markers in the throwaway database, with the machine busy.

## Pattern C: no rule

No clean signal in the build. Measured:
- the record's best place came from the buying office (`office_upazila`): 1,307 works (8.5%), 14 rows of read 1 with
  1 wrong;
- the location words name districts (step 60's district words), none the marker's district: 44 markers, read 1's wrong
  item among them and no right one, but read by hand only about 8 of the 44 contradict; most are upazilas that share
  a district's or a division's name, or a district name inside an institution's or union's name.

A reader of named places that knows upazila, district and division names apart would be new work, not built here.

## Tests

- `test_rules.sql` through the throwaway database: 1,281 cases plus 16 stage cases, all pass (rule 11: 44 new).
- `about.int.test.ts`: 36 of 36. New: four works (a look-alike with a word more; one of the same name spelt otherwise
  and one with a status word; one part refused takes the other; a look-alike with a word the phrase lacks), the step 37
  list, and the check failing alone on an item that gains a better look-alike. Without the rule 10 tests fail.
- `pnpm typecheck`, `pnpm lint`; unit tests 167 (auth, no settings) and 1,768 (the rest, with settings).

## Not done

- The real build with this rule has not run (the build lock was held), and `reconcile.ts` was not run.
- Patterns A's "word more" case and C get no rule; read 2 may meet them again.
