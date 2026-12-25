# C7 — Area step, passkey offer, second device

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs alone.

**Goal.** The area step (the map's place first, search, skip), the passkey offer shown once, and the same account on a second device.

**Checks to make true:** B7, B8, B15 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 l; "C7"; PLAN "C7" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C7" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C7" and PLAN §7 name for B7, B8, B15: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- the chosen area is followed and can be unfollowed on Following;
- a second browser context signing in by code finds name, area and follows; a follow made there before signing in becomes the account's;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- passkey tests need the origin `http://localhost:<port>`; nothing here reads a position (C8);
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c7-area-passkey` (from `net2-step`) · worktree `.claude/worktrees/net2-c7` · dev and e2e port 3242 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c7` · handoff `docs/handoff/83-net2-c7-area-passkey.md`.
