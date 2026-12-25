# 78 — Card K11e: a landmark of a line or area work is no site

Branch `k11e-landmark-not-site` from `origin/main` at `4145539` (K11c). One precision rule in step 37.
The sheet, prompt version, payload, `etl.loc_hash_*`, `36_locate.sql` and `validate.ts` are untouched:
the 24,902 answered items stay valid.

## What changed

- `etl/build/loc_agent_rules.sql`: `etl.loc_line_work(title)` gives the line or area class a works title
  describes (`embankment`, `bank_protection`, `highway`, `power_line`, `waterway`, or null) and
  `etl.loc_landmark_only(kind, title)` says whether a feature of that kind is then only a landmark:
  river bank, embankment and highway classes whatever the kind; power and waterway classes only for
  `market` / `growth_centre`. No TypeScript twin (nothing mirrors it). The file stays self-contained
  because `loc.int.test.ts` loads it alone, so the road number is the capital-and-dash form RHD titles
  use, not all of `etl.rhd_road_nos`.
- `etl/build/37_loc_agent.sql`: the `ok` set joins the item (`pub_next.loc_candidate` on record, part,
  hash) and drops a pick when `etl.loc_landmark_only(f.kind, title_en || title_bn)`. Gate off: the
  `do` block returns before this, so nothing changes.
- `etl/build/test_rules.sql`: 40 cases (bank works, both banks, "protection work" with and without a chainage,
  a clinic's site protection, soil erosion at a gate, embankment, an RHD drain at a chainage, a bazar
  drain, a school beside a numbered road, a feeder, canal dredging, a school pond, Bangla bank work,
  বেড়িবাঁধ in both spellings of ড় and without chandrabindu, with and without a chainage, ঘাট বাঁধাই,
  a clinic named after a বাঁধ, a school named after a polder (keeps its pin), a market beside an
  embankment, both spellings of ট্রান্সফরমার; kinds market, growth_centre, school, uhc, null).
- `src/lib/loc/loc.int.test.ts` ("step 37"): a mock bazar `osm:bazar` (kind `market`) picked by LS-10
  (a river-bank protection title: no row) and LS-11 (a market shed: row kept).
- `docs/LOCATE.md` method 7, the decision-rule bullet.

## Measured (read-only: `deshmap_test` `loc_k11.full`, `app.loc_answer`, `app.loc_audit`; live `pub`)

Accepted decisions computed as `etl.loc_decisions` does (two labels, one feature, current hash), latest
audit per item: 17,439 accepted, 872 audited (830 right, 10 wrong, 32 unsure), the `pnpm loc:gate`
read-out of READERS.md §13. Each rule variant was run on the same rows (the chosen one with the
functions' exact bodies).

| variant | accepted removed (records) | audited removed: right / wrong / unsure | audit precision kept | Wilson lower bound |
|---|---|---|---|---|
| none (before) | 0 | - | 830/872 = 95.18% | 93.55% |
| A narrow: market + bank / embankment | 92 (91) | 1 / 5 / 0 | 829/866 = 95.73% | 94.17% |
| A2 market + all classes, keep "protection of <the market>" | 90 (89) | 0 / 8 / 0 | 830/864 = 96.06% | 94.55% |
| B market + all classes (the card's first version) | 105 (104) | 1 / 8 / 0 | 829/863 = 96.06% | 94.55% |
| **chosen**: bank / embankment / highway any kind; power / waterway market only | **122 (120)** | **1 / 8 / 0** | **829/863 = 96.06%** | **94.55%** |
| D wide: all classes, any kind | 141 (139) | 4 / 8 / 0 | 826/860 = 96.05% | 94.53% |
| E market + class, or a BWDB / RHD / power office | 111 (110) | 1 / 8 / 0 | 829/863 = 96.06% | 94.55% |
| chosen kinds, looser words (bare "protection work", "apron", "dike", "slope protection") | 126 (124) | 1 / 8 / 0 | 96.06% | 94.55% |

Chosen rule, the 122 decisions: by kind market 106, school_secondary 5, school_primary 5, mosque 2,
college 1, ghat 1, temple 1, madrasa 1; by class bank_protection 103, highway 8, embankment 6,
power_line 3, waterway 2. Of 17,034 records whose every part is accepted, 115 lose their pin (a
multi-part work goes whole or not at all); on live `pub` today 112 of them are undrawn and 3 already
have a pin or line from another method.

- **Removed "right"**: C-783935, geo-bags on 50 m of the Jamuna bank "for protection of" a bazar. The
  same bazar's 300 m stretch (C-887530) and four consecutive 150 m stretches protecting another bazar
  (C-869268/9, C-869274, C-869285: one point for 600 m of bank) are the same work shape; a pin at the
  bazar is not the site of a bank line, so it goes with them.
- **Kept "wrong"**: C-224015 (another madrasa's name) and C-561503 (a school in another upazila):
  not this pattern.
- **Removed wrong** (8 of 10): C-466811, C-606812, C-696529, C-790310, P-1122599 (bank protection),
  C-378309, C-95146 (drains on RHD roads Z-7714, Z-4602), C-166119 (tree cutting along feeders).
- Why not A2: keeping "protection of <market>" saves the one right audit but keeps 15 bank lines
  pinned to a market point, the Zaforganj four among them. Why not D: power words also hit
  transformer and LT-line jobs at health complexes, which are at the complex (3 right audits lost:
  C-2725724, C-8150, C-898048). Why not E: an office says who built it, not what; it adds 6 market
  picks with no line word (a regulator, illegal structures cleared at a bazar) and catches no more
  wrong ones. Looser words also removed a community clinic's site protection (C-113918), a school's
  repair package (C-822080), a drain whose romanised "dike" means a side (C-685823) and a bazar's
  pond-side road (C-173043).
- The 16 non-market removals are all river-bank or embankment works at a school, mosque, college,
  temple or launch ghat (none audited): the same landmark shape.

## Tests

- New `test_rules.sql` cases: run alone against `loc_agent_rules.sql` in a scratch database
  (`deshmap_test_k11e`, dropped after): 40 pass. The whole `test_rules.sql` was not run (it needs the
  build's `00_rules.sql` set-up); it runs at the next build.
- `loc.int.test.ts` run on the scratch database: 10 pass. With the rule's text input swapped for the
  office (rule never fires) the step-37 test fails on LS-10, as it should.
- `pnpm typecheck && pnpm lint && pnpm test`: pass (1,344 tests, settings loaded).
- Step 37 not run on real tables (no build).

## Review fix round (same day)

The reviewer reproduced the first round's numbers (121 removed; audited 1 / 8 / 0) and asked for:
an embankment or polder work only with a chainage (schools, mosques, clinics and markets are named
after polders and embankments: "Char Bagga Pailot Polder Primary School", "বুড়ির বাঁধ কমিউনিটি
ক্লিনিক"); "both bank(s)"; both spellings of ড় in বেড়িবাঁধ, বেড়িবাধ without chandrabindu and
ট্রান্সফর্মার; the docs to say the highway type is any work with "road", an RHD number and a
chainage, and that `growth_centre` counts as a market. After it: 122 removed (+1, C-609353,
unaudited, "Protection of both bank" of a river); all 6 embankment removals keep a chainage and stay;
the audited counts and the precision are unchanged (the other variants in the table are the first
round's; each would gain the same one bank row).

## Left for later

- Reconcile check, once `etl/check/reconcile.ts` is restructured: no `record_place` row with `method =
  'agent_site'` whose `how.feature.kind` and the record's item title give `etl.loc_landmark_only`.
- `validate.ts` still loads such a pick; an audit draw after this lands should exclude them, or the
  audit sample spends verdicts on picks that are never placed.
- Reviewer's item 4, left alone: a feeder road (power words in a road's name), a single transformer
  at a market, and ghat works, are not sharpened.
- `pnpm loc:gate` and the audit draw do not apply this rule yet: the gate's precision is still
  measured on every accepted decision, the removed ones included (96.06% is the figure once they are
  left out).
- Bangla titles are matched without `etl.bn_fold` (not loaded in this file); no Bangla title was among
  the removals.
