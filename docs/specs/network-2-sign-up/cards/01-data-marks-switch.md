# C1 — Data, marks and locks, switch

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). First card, runs alone.

**Goal.** The schema of the whole step, the switch, the rule functions and the stores every later card calls. Nothing a visitor can reach.

**Checks to make true:** B21, B26 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 a, b, o; §3; §5; PLAN "C1" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C1" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C1" and PLAN §7 name for B21, B26: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- migration `161_signup.sql` exists, is additive, and is applied to the **test** database only; `pnpm test:int` passes on it;
- `netSignup()` is off unless `DESHMAP_NET_SIGNUP=on`; `e2e/net2-off.spec.ts` passes in the normal suite and `E2E_NET2=1` selects the `net2-*` specs;
- no column of the new tables holds a detail in clear (the test proves it); `unlock()` is tested and called by nothing else;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- `.env.example` gets names only, never a value;
- every later card depends on the names you export: list them, with one line each, in the handoff;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c1-data-marks-switch` (from `net2-step`) · worktree `.claude/worktrees/net2-c1` · dev and e2e port 3241 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c1` · handoff `docs/handoff/77-net2-c1-data-marks-switch.md`.
