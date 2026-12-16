# 43 — L2-fix: the method-3 fix round (named institution → gazetteer point)

Brief: `~/records/deshmap-round2/cards/l2-fix-round.md`. Owner's go-ahead 16 Dec 2026. Branch `l2-fix`
from main (86c449d), with the interrupted round `l2-fix-wip` (595eaf0) merged in and finished.
Reference: docs/LOCATE.md "Method 3 as built", parts a, d, e, f and the new part **j**.

## Outcome

The reader faults the independent check of L2, the school audit and the hold-out found are fixed,
each with a case in `etl/build/test_rules.sql`. Measured once after: tier A within 150 m rose from
64.9% to **68.1%** (670 cases, Wilson low 64.4%), misses over 1 km fell from 155 to 120. It does not
clear the bar (97%, Wilson low 95%), and it cannot by tuning: typed pins of the same institution agree
with each other within 150 m in only 66-80% of pairs, and tier A now sits at that ceiling (LOCATE "j").
**Both gates stay off; nothing new is shown.** No `app.loc_gate_eval` row recorded.

## What was fixed (00_rules.sql `etl.site_phrase` unless said)

- Names of common words only ("Bari Jame Mosque", "Pablic Graveyard", "Durga Mondir", "Uttar Para"):
  not read (`etl.site_weak_words`; changed in the fix round below), and a title naming one beside
  another is not whole.
- Distinguishing words ("Girls", "Technical", "Model", "Pilot", "Zilla", "Academy", "Moddho" …):
  `etl.inst_marks`; in `36_locate.sql` names whose marks differ score 0.7 at most (look-alike, never
  a match).
- "High", "Secondary", "Junior" in a school's name set the level ("Primary" too).
- Landmarks: a lane, goli, pond, crossing ("more"), "via"; a Bangla road title (থেকে, পর্যন্ত, রাস্তা,
  সংলগ্ন …); "near", "beside", "in front of", "Near At"; a drain's "from … to" end across a bracket.
- Lists: marks without brackets ("a … .b …"), with one bracket ("i) … ii)"), numbers glued to words
  (two or more), upper-case names before "&", a kind glued to a word ("northRngps &"), an office as
  a second site, every item must name a kind.
- "… Ophthalmology & Hospital Dhaka" is not Dhaka's hospital (a kind ending a longer name).
- Tier B only inside one of the record's upazilas (`36_locate.sql`); the feature's village
  corroborates only when it is not its own name.
- Coordinates typed in the work's records that a pin check refused count against the match (> 150 m
  dropped, > 500 m logged in `bld.loc_conflict`).
- The page's words (`src/lib/i18n/messages/{bn,en}/loc.ts`, `src/lib/loc/how.ts`): uniqueness is
  claimed only within the open datasets DeshMap uses ("the open datasets DeshMap uses have no other …"
  / "দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে … আর কোনো … নেই"); the LGED survey's year said only when the
  row has one; a city corporation named as such; "the title names N places" once for multi-site titles.
- `etl/gz/build_feature.sql`: the LGED survey's title says its rows' real dates (2001-2007, mostly 2006).

This session's own additions on top of the WIP: cases for "i) … ii)", upper-case numbered names, "Reg
and", "Durga Mondir", a mosque lane, a Bangla road beside a mosque, three `inst_marks` pairs; a vitest
case checking every source × with/without place in both languages never says "the only" / "একমাত্র".

## Numbers before / after

| | before (12 Dec) | after (17 Dec) |
|---|---|---|
| back-test works | 20,965 | 20,634 (live build of 16 Dec) |
| tier A: n, within 150 m, Wilson low, within 500 m, median | 755, 64.9%, 61.4%, 74.7%, 34 m | 670, 68.1%, 64.4%, 77.6%, 28 m |
| tier B: n, within 150 m, Wilson low | 102, 52.9%, 43.3% | 84, 53.6%, 43.0% |
| misses over 1 km (A and B) | 155 | 120 |
| disagreement > 500 m | 25.3% | 22.4% |
| truth against itself (core 1 / 2 / 3+ words) | 63 / 67 / 81% | 67 / 66 / 80% |
| fixture, one institution: n, precision, recall | 150, 0.947, 0.780 | 149, 0.953, 0.780 |
| hold-out: n, precision, recall | 50, 0.840, 0.724 | 47, 0.872, 0.707 |
| production A or B: records / works | 21,577 / 11,607 | 20,108 / 10,788 |
| school audit (200, by hand) | 90.5% | not re-run |

`gazetteer_a`: not passed (precision 0.681, Wilson 0.644, disagreement 0.224, no passing audit).

## How it was run

- `pub_next` did not exist (the nightly had swapped it in), so step 36 ran on views
  `pub_next.{record,place,place_alias,road}` over `pub` (read only), dropped afterwards. `pub` untouched.
- `LOC_EVAL=1 etl/build/build.sh --only 36`: 1,195 s, rc 0, rows added 0. `pnpm loc:eval` (no
  `--record`). Hold-out: `SITE_PHRASE_SET=holdout etl/build/test_locate_fixtures.sh`.
- The build installed this branch's rules in `etl`; they differ from the live fingerprint (as main's
  do too: checked, main's rules do not match it either), so the hourly update waits for the 07:10
  nightly, which reinstalls the deployed rules.

## Tests

- `test_rules.sql`: 16 stage + 559 other cases, all pass (run in a transaction, then by build.sh).
- `test_locate_fixtures.sh` (labels): pass inside the build.
- `pnpm vitest run src/lib/loc`: 90 pass. `pnpm typecheck`, `pnpm lint`: clean.
- No SQL function changed signature (two new ones; `site_phrase` gained a column in the fix round,
  read by no TS code), so no `test:int`; no UI change, so no e2e.

## Fix round (independent review, 17 Dec 2026)

**All numbers above are from before this round.** Step 36 was not run again (it would reinstall the
branch rules in `etl` and pause the hourly update); the first full build after the merge measures it.

| fix | where | expected direction |
|---|---|---|
| Step 36's four decisions as functions with cases: `etl.m3_name_cap` (marks differ → ≤ 0.7), `etl.m3_tier` (B only in the record's upazila), `etl.m3_village_corroborates` (own name not corroborating), `etl.m3_refused_xy_drops` | 00_rules.sql, 36_locate.sql | none: recomputing `bld.m3_judged` from the 17 Dec tables in a rolled-back transaction gives the same count in every tier |
| A pond right after the kind word is the site's own ("Rampur Jame Mosque Pond", "… Kali Mondir Pond", "… মসজিদ পুকুর"); a pond a word later, lane, goli … stay landmarks | `etl.site_phrase` | a few more sites read, each within about 100 m of its pond |
| A refused typed pair drops a match only when it lies outside the record's upazilas; inside, logged only | 36_locate.sql `m3_own_xy` | about 43 more at A or B (named union, name ≥ 0.97); the far-miss count may rise by a few |
| Weak words compared after `dm_skel` too ("Bitul" = "Baitul", "Nur" = "Noor"); a weak name is returned (`weak` column) and placed only when no other feature of its upazilas, any kind, shares its core or skeleton (`bld.m3_weak`) | `etl.site_phrase`, 36_locate.sql | up to about 173 more unique sites; names a spelling let through before now need that uniqueness (a few fewer); weakest part of the round, to read in the first audit |
| how.ts comment: 9,144 of 26,827 survey rows carry no date | src/lib/loc/how.ts | none |

`etl.site_phrase` gained an output column (`weak`), so it is dropped and created again. Tests:
`test_rules.sql` 16 stage + **585** other cases pass (rolled back): pond ×6, weak/skeleton ×3, and
17 `m3_*` cases, among them a name with differing marks scoring 0.7 and reaching no tier above C, a
corroborated B outside the record's upazila given C, own-name village false, a refused pair inside
the upazila not dropping. Vitest src/lib/loc 91 pass (new: the LGED title in build_feature.sql says
"rows dated 2001-2007" and no 2005). Typecheck, lint clean. Reading fixtures on `deshmap_test` (branch
rules installed there, not in `deshmap`): labels 149 / 0.953 / 0.780, hold-out 47 / 0.872 / 0.707,
unchanged (the hold-out scored once more, no longer blind).

## Open

- **Owner:** whether method 3 can ever be certified against typed pins (it cannot reach 97% while the
  truth agrees with itself 66-80%); an independent truth for schools (EIIN with coordinates), a new
  school audit of 200, and the LGED licence (open decision 7).
- The school audit was not re-run after the fixes; the 120 far misses were not read by hand.
- The hold-out has now been scored twice and two of its faults were fixed: it is no longer blind.
- Left from L2: tier C into `pub_next.loc_candidate`; "Durgapur" / "Darga Para" skeleton collision.
