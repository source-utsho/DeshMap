# C4 — Code and join addresses

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs beside C5.

**Goal.** The five addresses PLAN §4 marks C4. Sign-in by code works at request level from here on, so the sign-in sentence of `docs/SPEC.md` §8 changes in this card (SPEC of this step, §7, gives the meaning).

**Checks to make true:** B10, B11, B28 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 d, e, f; §4; PLAN "C4" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C4" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C4" and PLAN §7 name for B10, B11, B28: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- known, unknown and refused addresses get the same body and status, by `file` and by `screen`;
- a POST without the site's origin is refused; per-address limits answer 429; the sixth try fails even with the right code;
- every new address answers 404 with the switch off (`net2-off` still passes);
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- no screen in this card;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c4-code-join-routes` (from `net2-step`) · worktree `.claude/worktrees/net2-c4` · dev and e2e port 3244 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c4` · handoff `docs/handoff/80-net2-c4-code-join-routes.md`.
