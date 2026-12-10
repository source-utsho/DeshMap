## Round 2, stage 0: the ground (docs, migration 300, location fixtures)

One commit on `main`. Checks on the tree: `pnpm typecheck` clean; `pnpm lint` 0 errors (1 warning in
`.claude/worktrees/integration/…`, an old worktree that is not part of main); `pnpm test` 86 files,
883 tests passed (the new fixture test included). No server was started; no port used.

### What was built

1. **`docs/LOCATE.md`** — the location engine as designed in the round-2 record `locate-design.md`,
   written as the team's reference: rules, the methods table (0 typed coordinates, 1 cited LGED road
   IDs, 2 purchases, 3 named institution → gazetteer, 4 LGED chainage stretch, 5 bridge at a chainage,
   6 RHD roads from OSM `ref`, 7 agent sessions, 8 citizen confirmation) with gate keys, evidence
   codes, owner session and a **status** per method (all **planned · gate off**), expected yields,
   the `gz` schema and its runner and sources, each method's rules, tiers A/B/C, gates and their bars,
   the agent-session flow with validators, decision rule, audit and files, **the instruction sheet**
   (`dm-loc-1`, between `<!-- LOC PROMPT START/END -->`, to be mirrored into `src/lib/loc/prompt.ts`
   with a test by L4), citizen confirmation, what is stored (`how`, columns, evidence codes, drop
   reasons, badges), licences, the fixtures, files, rollout and open owner decisions.
2. **`db/migrations/300_location_gates.sql`** — `app.loc_answer`, `app.loc_audit`, `app.loc_gate`,
   `app.loc_gate_eval` and the trigger `app.loc_gate_guard`. Applied with `pnpm db:migrate` on
   `deshmap` and on `deshmap_test` (10 Dec 2026); 12 gate rows, all closed, on both.
3. **`docs/ARCHITECTURE.md`** — module-map rows for the round-2 owners; migration ranges 300-349
   (location answers and gates), 142-149 (contributions additions, `142_site_confirm.sql`), 350-399
   (new record sources); dev ports 3251-3259; the four new namespaces.
4. **`docs/DESIGN.md`** — a "Round 2: the phone app" part: how sure a position is (works, basis
   rings, the visitor's dot and halo, distances, the privacy line), the three panes, **Live map**,
   **Camera view**, **Stories**, **Capture and Find it**.
5. **Fixtures** in `etl/build/fixtures/` (headers say how each was drawn, the seed `dm-r2-20261210`,
   and every column):
   - `site_phrase_labels.tsv` 300 and `site_phrase_holdout.tsv` 100 (never tune on it): current works
     with an institution word, strata work type × source (C/T/G+L), square-root allocation; labels
     `site` 186/60 · `road_landmark` 63/21 · `list` 26/9 · `none` 25/10, with `inst_name`,
     `inst_type`, `core`, village/union/ward, a note;
   - `chainage_labels.tsv` 150: current works stating a chainage range, strata work type × source;
     every stated chainage in metres, in order (stretches and single points), the written form;
   - `typed_gps_labels.tsv` 100: works with coordinate text, fixed quotas per written form (C 84, P 16);
     pairs as typed (9 titles with several pairs, one of them the two ends of a river-bank stretch; 2
     true DMS converted), `in_bd`, the form.
   - `location-fixtures.test.ts` keeps them honest (counts, columns, vocabularies, hold-out disjoint,
     coordinates as typed in the title).
6. **i18n**: namespaces `live`, `camera`, `story`, `loc` (one `title` key each) registered in
   `messages/types.ts` and `messages/index.ts`, so no later session edits the index.
7. `CLAUDE.md` points at `docs/LOCATE.md`.

### Deviations (the docs say so)

- **Gates are in `app`, not `gz.method_gate`** as the design had: `gz` is swapped whole at every
  reload and `pub` nightly; a gate decision and its measurements must survive both. A gate can be
  enabled only when `last_eval_id` is a passing `app.loc_gate_eval` row of the same method (trigger;
  tested by hand in a rolled-back transaction: refused with no eval, refused with a failing eval,
  accepted with a passing one).
- Migration file name is `300_location_gates.sql` (the design said `300_location_answers.sql`).
- `app.loc_answer` keeps a stretch answer in `pick` (`end1` / `end2` / `unknown`) instead of a
  separate `end_pick`; adds `task` to the unique key, `prompt_version`, and stretch reasons
  (`meets_higher_class_road`, `end_name_matches`, `ends_unclear`). Candidate ids are `c` + 1-12 hex
  digits (so the word `coarser` can never pass as a candidate id; caught in testing).
- Record-id checks on these tables accept any 1-3 capital-letter prefix (new record kinds come in
  round 2), not only T/C/P/L/G.
- Gate keys split methods 3, 4 and 7 into two gates each (tiers A/B; stretch/direction; site/direction).
- Method numbering 0-8 is fixed in LOCATE.md; the design (1-9) and the plan (4 and 5 merged) differ.

### Measured while sampling (10 Dec 2026, read-only on DeshMap's `pub`)

- Current works (tender open/closed, or under way and overdue or before planned completion): 68,372.
- Institution-word pool among them: 19,535 titles. Chainage-range pool: 10,290.
- Coordinate forms over all works: no title writes coordinates in Bangla digits or as "N … E …";
  "Latitude :" with a space 1,945; misspelt labels 582; degree signs 427 (most are decimal degrees with
  °, true DMS is rare); several pairs ~1,220. Two sampled pairs lie outside Bangladesh as typed.

### How to use and check

```
set -a; . ~/services/deshmap/deshmap.env; set +a
pnpm exec vitest run etl/build/fixtures/location-fixtures.test.ts
docker exec -i deshmap-pg psql -U deshmap -d deshmap -c "select method, method_no, enabled, threshold from app.loc_gate order by method_no"
```

To open a gate (L sessions): insert the measurement into `app.loc_gate_eval` (`passed` true only when
the bar in `threshold` is met), then `update app.loc_gate set enabled = true, last_eval_id = <id>,
changed_by = '<session>' where method = '<key>'`; update the method's status in LOCATE.md.

### What is left

- Everything in LOCATE.md "Files" under **Add** and **Change** (methods 0-8, `etl/gz`, `src/lib/loc`,
  scripts, `142_site_confirm.sql`); `src/lib/loc/prompt.ts` must equal the sheet in LOCATE.md.
- `etl/build/test_rules.sql` cases for the forms the fixtures cannot hold (Bangla digits, "N/E",
  invalid DMS such as 22°68'85.792", swapped pairs).
- The `live` namespace is not a client namespace yet: the live session decides (`ClientMessages` or
  `CLIENT_NAMESPACES` after measuring the 170 KB budget).
- docs/DATA.md new record prefixes (records session) before migrations 350-399.
- Owner decisions listed at the end of LOCATE.md (ODbL default, swapped pairs, purchases in feeds,
  osmium, ADB).
