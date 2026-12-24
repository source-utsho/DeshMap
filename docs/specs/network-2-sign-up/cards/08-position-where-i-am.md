# C8 — A member's position; "Where I am now"; the rule change

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs alone. **Starts only when the orchestrator says the owner has said yes to the sentence in SPEC §7.**

**Goal.** The position store and its address, the button in the area step, and in the same pull request the changed hard rule in `CLAUDE.md`, `docs/SPEC.md` and Privacy.

**Checks to make true:** B30, B32 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 m; Risks 2, 3; SPEC §5 and §7; PLAN "C8" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C8" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C8" and PLAN §7 name for B30, B32: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- the spec's lines are on screen before any tap; a granted made-up position sets the upazila, offers the union and follows the area; refusal leaves the search working;
- one row per member, replaced; no column of any `app` table holds the coordinates in clear (the test searches them all);
- coordinates travel in one POST body and in no address, log line or limit key; you checked the database's statement-logging settings (read-only) and reported what you found;
- `CLAUDE.md` carries exactly the sentence the orchestrator gives you from SPEC §7, and no other change;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- you change a hard rule only with the words the orchestrator passes on as approved by the owner. If the brief and SPEC §7 differ, stop and ask;
- "Near me" and the live map are not touched;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c8-position-where-i-am` (from `net2-step`) · worktree `.claude/worktrees/net2-c8` · dev and e2e port 3243 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c8` · handoff `docs/handoff/84-net2-c8-position-where-i-am.md`.
