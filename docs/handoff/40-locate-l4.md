# 40 — L4: agent sessions for unclear location cases (method 7)

Branch `l4-agent`, worktree `.claude/worktrees/l4-agent`, 11 Dec 2026. Reference: docs/LOCATE.md
"Method 7" (rewritten to what was built), its two sheets, "Running real reader sessions".

## What was built

- **Sheets.** `src/lib/loc/prompt.ts`: `LOC_PROMPT` (the reader's sheet) and `LOC_AUDIT_PROMPT` (the
  third session's), each quoted word for word in docs/LOCATE.md between markers; `prompt.test.ts`
  keeps them equal, checks the version against the SQL and the reasons against the sheet and
  migration 349, and parses the example lines with the importer's schemas. **Deviation: version
  `dm-loc-2`, not `dm-loc-1`.** dm-loc-1 had no way to ask about one institution of a work naming
  several, no reason fitting `multi_site`, and did not say which reasons go with which pick or that
  ids differ between readers. dm-loc-1 was never used for an answer.
- **Items** (`src/lib/loc/item.ts`): the payload step 36 stores (`PayloadSchema`, zod: site and
  stretch), the queue line a reader sees (`renderItem`: names, kinds, sources, distances in words, no
  coordinates, no feature ids, no scores; typed coordinates in texts masked; a line still showing a
  coordinate-like number is not written), per-file candidate ids and order (salt = the file's name)
  and per-file order of a road's ends, and `input_hash` (`hashBasis`: strings only; distances left
  out on purpose).
- **Validators** (`validate.ts`): shape, stale hash, pick among *this file's* ids or words, the
  picked candidate re-checked (type not ruled out, `site_ok`, inside the area, unflagged), `coarser`
  place among the record's places and ancestors, each reason checked against the facts, the note
  (≤ 200, no coordinates, no links); a stretch pick is stored canonically (`end1` = the line's start).
- **Decision rule** (`decide.ts`): accepted / agreed_no_site / disagree / waiting; `decideParts` for
  multi-site works (every part accepted, distinct features); `judgeAgentGate` (agreement ≥ 85%, audit
  ≥ 95%, Wilson ≥ 92% for sites; floors 50 items and 30 audits); `auditDrawSize` (5%, at least 10).
- **SQL twins** (`etl/build/loc_agent_rules.sql`, run by `build.sh` right after `00_rules.sql`):
  `etl.loc_prompt_version`, `etl.loc_hash_basis`, `etl.loc_hash_candidates(table)`,
  `etl.loc_decisions(table)`, `etl.loc_site_placements(table)`, `etl.loc_agent_directions(table)`.
- **Step 37** (`etl/build/37_loc_agent.sql`): fixes the shape of `pub_next.loc_candidate` (creates it
  empty if 36 did not), hashes it, keeps `bld.loc_agent_decision`, and only while `agent_site` is on
  adds P1 `site_agent` rows (method `agent_site`, confidence medium, source `agent_session`, the
  feature's licence, `how` with the feature's names and source title) for features still `site_ok`
  with a point and no flag, lying in a union or upazila the record names, on records with no pin or
  line. Reads `app.loc_answer`, never writes it.
- **Scripts** (`package.json`): `loc:export`, `loc:import` (answers and audit verdicts; draws the
  audit), `loc:disagreements`, `loc:gate [--record]`; dry-run helpers `loc:pilot` and `loc:synthetic`.
  All take `--test-db --candidates <schema.table> --dir loc-<name>`.
- **Migration 349** (`349_loc_answer_several_sites.sql`, the top of 300-349): the reason
  `several_sites`. Applied to `deshmap_test` (by the int-test setup), **not** to `deshmap`.
- **Page:** `how.ts` says how an `agent_site` pin is known ("Two separate machine readings of this
  work each chose the same entry for it, X, in Y; the pin is there."), bn and en in i18n `loc`
  (`how.agent.site`, `how.agent.siteNoName`); the basis `agent` existed already.

## How to run and test

```
cd .claude/worktrees/l4-agent; set -a; . ~/services/deshmap/deshmap.env; set +a; unset DESHMAP_ORIGIN
pnpm typecheck && pnpm lint && pnpm test                        # 1001 unit tests; 57 in src/lib/loc
pnpm test:int                                                   # 23 files, 131 tests; loc.int.test.ts 8
# the dry run (deshmap_test only; pub read through a read-only connection)
pnpm loc:pilot --site 21 --multi 6 --stretch 10                 # → loc_pilot.loc_candidate (40 items)
O="--test-db --candidates loc_pilot.loc_candidate --dir loc-pilot"
for k in site multi stretch; do pnpm loc:export --task $k --per-file 10 $O; done
pnpm loc:synthetic --dir loc-pilot && pnpm loc:import $O
pnpm loc:disagreements $O && pnpm loc:gate --task site $O
```

## Measured

- Pilot: 40 real items from the live `pub` (21 sites, 9 parts of 4 multi-site works, 10 stretches).
  Site candidates are other works' typed pins (`deshmap_pin:<record>-<seq>`), the one gazetteer-like
  source `pub` has; works whose own typed pin was refused as outside the named union come first. Almost
  all are mosques, as LOCATE.md predicted for typed pins. The SQL and TypeScript hashes agree on all 40
  (and on the fixtures).
- Synthetic run (rule-made answers, `synthetic-dry-run`, not a measure of readers): 80 lines loaded, 0
  rejected; decisions equal in TypeScript and SQL: sites 10 accepted, 19 agreed no site, 1 disagree;
  stretches 5 / 3 / 2; 9 placements (one accepted part waits for its sibling); audit 10 + 5 drawn and
  imported; gate measured and recorded as failing (too few items and audits), then the test rows
  removed. Step 37 on mock `pub_next`/`bld`/`gz` tables in `deshmap_test`: 0 rows with the gate closed,
  9 P1 rows with it open. A bad answer file was refused line by line (stale, another file's id,
  coordinate in the note, `several_sites` on a one-institution work, no model, not JSON).
- Not seen working: the refusal of a `synthetic…` model outside `--test-db` (the live
  `pub.loc_candidate` does not exist, so `loc:import` stops before reading any line); no real reader
  session has run (as instructed: answering both halves myself would not be independent).
- `deshmap` was not written: `app.loc_answer` there is empty, `agent_*` gates closed. `deshmap_test`
  keeps `loc_pilot.loc_candidate` and the pilot's synthetic answers and audits for whoever continues;
  the dry-run files are in `$DESHMAP_EXPORT_DIR/loc-pilot/`.

## Left, and how it hooks into the other tracks

1. **L2 (step 36, sites)** must fill `pub_next.loc_candidate` (`record_id`, `work_id` = the work's
   anchor record, `task 'site'`, `part` 0 or 1..`n_parts`, `n_parts`, `priority` lower first, `payload`
   per `PayloadSchema`) with tier C matches of current works, then `select
   etl.loc_hash_candidates('pub_next.loc_candidate')`. Its `create table` must match the one in
   `37_loc_agent.sql` (or leave creating it to 37 and only insert, if 37 runs first: it does not, so
   copy the statement). Payload fields L2 computes: `s_name`, `type_match`, `inside_area` (union + 2 km /
   upazila + 1 km), `outside_union_m`, `between_m`, `same_place` (cluster's other independent
   sources), `kind_in_union`, `alikes` (BANBEIS/DGHS), `places` with `ancestors`, `gz_snapshot`.
   `feature_id`s must stay stable across `gz` reloads. L2's new pins should go through the same pin
   checks as its gazetteer pins (`shared_point` for features etc.); 37 does not run them.
2. **L3 (step 36, stretches)**: for roads with `start_end = 0` on current works, add `task 'stretch'`
   rows (payload: road code, name, `length_m`, the chainage text, `ends.start` = the first point of
   `gz.road_line.line`, `ends.end`, each with `joins`, `joins_higher`, `features`, `union`;
   `first_end` from `etl.road_end_names`), hash them, and while `agent_direction` is on take
   `etl.loc_agent_directions('pub_next.loc_candidate')` (`start_end` +1/-1 per `road_code`) with
   `direction_evidence = 'agent'`. Whether such a stretch's basis is `agent` (evidence stays
   `road_stretch`) is L3's/the integration's call; `how.ts` has no line for it yet.
3. **Integration:** apply migration 349 to `deshmap` (renumber if main used 349); `build.sh` runs
   `loc_agent_rules.sql`; add the build check LOCATE.md lists ("every agent row has two agreeing
   answers on the current hash": `bld`/`pub` rows with `method = 'agent_site'` joined to
   `etl.loc_decisions`) to `etl/check/reconcile.ts`; the tiles and `getWork` already carry
   `site_agent` → basis `agent`.
4. **Then real readers** (stage 3): `pnpm loc:export` on the live candidates and the batch and prompts
   in docs/LOCATE.md "Running real reader sessions" (one fresh session per file, -a and -b never in
   one session, a third fresh session per audit file); `pnpm loc:gate --task site --record` only once
   ≥ 50 items and ≥ 30 audits are in. A site gate needs about 46 audits without a miss to reach the 92%
   lower bound. Consider a second model for the -b half: two sessions of one model share blind spots.
5. `scripts/loc-pilot.ts`'s phrase reader is crude on purpose (it found district names as markets and
   long numbered lists); it exists only for dry runs and should not be reused by L2.
