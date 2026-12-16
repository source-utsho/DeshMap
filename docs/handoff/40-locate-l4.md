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

1. **Done (L4-c, handoff 44).** **L2 (step 36, sites)** must fill `pub_next.loc_candidate` (`record_id`, `work_id` = the work's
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

---

# Fix round after the independent check (11 Dec 2026)

**Status:** all 11 findings fixed or answered, on branch `l4-agent` (worktree
`.claude/worktrees/l4-agent`), in the commit that adds this section. The gates stay off. Nothing was
written to the live `deshmap`; `pub` was only read (pilot, over a read-only connection). No server
was started. No new migration (349 is still the only one, still applied to `deshmap_test` only).
The sheet is now **`dm-loc-3`** (`dm-loc-2` was never used for a real answer), so every hash changed;
the stale pilot answers in `deshmap_test` are simply never read again.

## Per finding

1. **major, `unsure` dropped from the gate.** Fixed. `AgentGateStats` now carries `nRight`, `nWrong`,
   `nUnsure`; `judgeAgentGate` computes precision and the Wilson bound over right + wrong + unsure, so
   an unsure verdict is not a right one. The check's case (30 right, 500 unsure) now fails with
   "audit precision 5.7%; at least 95% (500 unsure count as not right)" (`decide.test.ts`).
2. **major, no back-test.** Fixed in the tooling; the owner may still rule. The gate now needs a
   back-test unless the threshold says `"backtest": false`. A back-test table = a candidates table +
   `truth` jsonb (`{m: {feature_id: metres from the typed pin}}`, computed in the database, or
   `{zero_end}` for a stretch). Its items go through the same export / readers / import, and
   `pnpm loc:gate --backtest <table>` scores accepted decisions on them (`scoreBacktest`: within
   150 m). Bars: `backtest_precision` / `backtest_wilson_lo` default to the audit's (95% / 92%), at
   least 50 accepted (`n_min_backtest`). The recorded test set is `agent_audit_agreement_backtest`.
   `pnpm loc:pilot --backtest N` builds a stand-in in `deshmap_test` (`loc_pilot.loc_backtest`): works
   with a typed pin, own pin and identical titles left out, the union counted as named only when its
   name is a title word. LOCATE.md's gate table now matches the plan.
3. **minor, step 37's guard and the pin checks.** Fixed. Step 37 now uses the record's *best* place:
   - for a union (P3), the feature must be in it or within 2 km of its outline;
   - for an upazila (P4), it must be in that upazila;
   - a feature agreed for records whose best places differ is dropped (`shared_point`, run in 37
     because 36 never sees these rows);
   - a multi-site work is placed whole or not at all after those checks.

   A new int test runs the real `37_loc_agent.sql` on mock `pub_next`/`bld`/`gz` tables inside a
   rolled-back transaction. With the old file the test fails: it placed a feature about 5 km outside
   the union and one feature for two unions. `etl/check/reconcile.ts` gets "agent pins without two
   agreeing readers on the current hash" (it skips while `pub.loc_candidate` does not exist; **not run**,
   since reconcile needs a full build).
4. **minor, file names collide.** Fixed. `claimFiles` (files.ts) creates names exclusively and takes
   the next free number. Export and the audit draw use it. Seen: two exports in one minute wrote
   -002 and -003 and left -001's md5 unchanged. Unit test included, with concurrent claims.
5. **minor, a reader's import tells it about agreement.** Fixed. `pnpm loc:import --file` prints
   only its own lines' loaded and rejected counts and draws no audit. Only a whole-folder import
   draws. The draw now tops up to 5% (at least `--audit-at-least`, default 10) of *all* accepted
   decisions less those audited or pending. Before, a decision accepted during a reader's import
   was never counted. Seen: the top-up went from 5 to 10 of 11.
6. **minor, reason shopping.** Fixed. Every candidate pick needs `s_name ≥ 0.5` (`PICK_NAME_FLOOR`),
   whatever the reason; the check's `two_sources_agree` at s_name 0.1 is refused. The
   `name_and_type_match` refusal no longer reveals the hidden score. The sheet says so (rule 6).
7. **minor, `end_name_matches` on both ends.** Fixed. The name must be at that end and not at the
   other. A feature matches only when its name holds the whole first-end name, so a bare "Bazar"
   does not; a union matches when its name is a word of it. Tests for both of the check's cases.
8. **minor, free-text filter gaps.** Fixed. `freeTextProblems` covers:
   - reader notes and audit notes;
   - model ids, which also must match `[A-Za-z0-9._:@-]`, at most 80;
   - NFKC (full-width digits), degrees-minutes-seconds without symbols, plus codes;
   - any scheme, a host with a path, and common TLDs (`.io`, `goo.gl`…).

   Every example from the check is refused in `validate.test.ts`; ordinary notes ("24.38 m long")
   pass.
9. **minor, ordinary decimals taken for coordinates.** Fixed. A coordinate is now:
   - one in-range number with 4 or more decimals;
   - or a lat/lon pair with 2 or more decimals each, within 30 characters;
   - or degrees with minutes.

   "Bridge 24.38 m", "Tk 25.50 lakh" and "Ch. 22.500-24.000 km" stay. Found on the way: `COORD` was
   a shared global regex, so after a match `maskCoordinates` started late, missed masks and the
   item was dropped. It is now a fresh copy per call.
10. **minor, `gz_snapshot` undefined, hash too narrow.** Fixed.
    - `gz_snapshot` is defined as the version of the candidate rules (for example `gz-rules-1`),
      bumped by hand, never a load date.
    - The hash now also holds: each candidate's kind, village, ward, union and upazila, the phrase
      kind, and the record's place ids (sorted).
    - TS and SQL changed together; the int test and the pilot (190 rows) show them equal.
11. **minor, docs.** Fixed.
    - The batch is pasteable (`bash -n` OK), reads only the `loc` and `loc-bt` folders, and includes
      the back-test.
    - "41" is now 40.
    - The dead "auditor is a reader" check is gone. In its place, a verdict is refused unless its
      item was drawn into the audit file of that name (seen refused). The auditor's independence is
      stated as the orchestrator's job.

## How to run and test

```
cd /home/deshloop/work/deshmap/.claude/worktrees/l4-agent; set -a; . ~/services/deshmap/deshmap.env; set +a; unset DESHMAP_ORIGIN
pnpm typecheck && pnpm lint && pnpm test      # 1011 pass (67 in src/lib/loc)
pnpm test:int                                 # 23 files, 133 pass (loc.int.test.ts 10, incl. step 37 on mocks)
pnpm loc:pilot --site 21 --multi 6 --stretch 10 --backtest 150     # about 2 min on the loaded machine
O="--test-db --candidates loc_pilot.loc_candidate --dir loc-fix"; B="--test-db --candidates loc_pilot.loc_backtest --dir loc-fixbt"
for k in site multi stretch; do pnpm loc:export --task $k --per-file 10 $O; done; pnpm loc:export --task site --per-file 50 $B
pnpm loc:synthetic --candidates loc_pilot.loc_candidate --dir loc-fix; pnpm loc:synthetic --candidates loc_pilot.loc_backtest --dir loc-fixbt
pnpm loc:import $O; pnpm loc:import $B; pnpm loc:gate --task site $O --backtest loc_pilot.loc_backtest
```

## Measured (dry run, `deshmap_test`; synthetic answers measure plumbing, not readers)

- Pilot rebuilt: 21 sites, 9 parts of 4 multi-site works, 10 stretches, and 150 back-test works with a
  typed pin, of which 26 have a candidate within 150 m of their own pin.
- The rule-made answers were accepted on 78 back-test items. **16 of those were within 150 m
  (20.5%)**, and 23 were more than 5 km away (namesake mosques elsewhere in the upazila). The
  synthetic audit of the live items said 8 of 8 right. So the back-test catches what an audit of
  "same name, same kind" cannot. This also warns L2: for `deshmap_pin` mosques, a name and kind
  match within an upazila is weak evidence.
- Gate output: `agent_site: 30 items with two readers, agreement 96.7%; audits 8/8 right …; back-test
  … 78 accepted, 16 right, precision 20.5%`, so it does not pass. `--record` stored
  `agent_audit_agreement_backtest`. I then removed that row and reset `last_eval_id` in
  `deshmap_test`.
- Left in place on purpose: `loc_pilot.loc_candidate`, `loc_pilot.loc_backtest` and their synthetic
  answers in `deshmap_test`; files in `$DESHMAP_EXPORT_DIR/loc-fix/` and `loc-fixbt/`.

## Hooks for the integration (changed from the first report)

1. **Done (L4-c, handoff 44).** **L2** also builds the **back-test table**. Its shape is the candidates table plus `truth jsonb`:
   - The material is typed P1 works that pass every pin check, as the plan's back-test.
   - The candidates come from the gazetteer, with the work's own `deshmap_pin` and identical titles
     left out.
   - Compute `truth.m` in the database, and hash it with `etl.loc_hash_candidates`.
   - It cannot live in `pub_next.loc_candidate`, because step 37 must not place those works.
   - Its name is up to the integration: `pub.loc_backtest` is what the LOCATE.md batch assumes.

   Also:
   - set `gz_snapshot` to a rules version, not a date;
   - give the payload the place ids the hash now reads.
2. **L3** provides stretch back-test rows (`truth.zero_end`) from roads whose zero end a typed pin and
   a chainage show, or `agent_direction` cannot pass. An owner ruling of `"backtest": false` in its
   threshold is the alternative.
3. **Integration:**
   - Apply migration 349, and merge `build.sh` and the `reconcile.ts` check. Run reconcile once
     `pub.loc_candidate` exists: I did not run it.
   - Step 37 now needs `pub_next.place.geom` for the 2 km test (step 30 builds it).
   - The first report's hook "L2 should run the pin checks on agent pins" is withdrawn: step 37 runs
     `shared_point` itself.
4. **Owner:** whether the agent gates need the back-test is now on by default, in line with
   PLAN.md. Relaxing it is a threshold key, not a code change.
