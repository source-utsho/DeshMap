# C3 — The area and opening on it

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs beside C2 (different files).

**Goal.** `areaOf`, `setArea`, `startPlaceOf`; the `signup` prop; map and feed start on the member's area.

**Checks to make true:** B16 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 l; §4 (the `signup` prop); Risks 4, 5; PLAN "C3" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C3" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C3" and PLAN §7 name for B16: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- a signed-in member with an area opens the bare address on it, map and feed; an address naming a place wins; "Whole country" stays;
- signed out, and with the switch off, the first screen is byte-for-byte as today; `e2e/map-budget.spec.ts` passes with the switch on (say the measured figure in the handoff);
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- the first load of `/` has 0.9 KB left: if the budget fails, use the fallback of Risks 5 and say so;
- your e2e needs migration 161 on the live `app` schema: the orchestrator applies it; until told it is live, run the integration tests only;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c3-area-open` (from `net2-step`) · worktree `.claude/worktrees/net2-c3` · dev and e2e port 3243 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c3` · handoff `docs/handoff/79-net2-c3-area-open.md`.
