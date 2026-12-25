# C2 — Code engine and senders

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs beside C3 (different files).

**Goal.** `requestCode`, `checkCode`, the `file`, `screen` and Postmark senders, the messages, the `dm_join` cookie proof, `finishSignIn`.

**Checks to make true:** B9, B12 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 c, e, f, g, h, i; PLAN "C2" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C2" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C2" and PLAN §7 name for B9, B12: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- the cases of B9 hold under parallel tries (integration test with the clock passed in);
- `screen` is set up only while the preview gate is on; `file` only when its folder is set; no contact key means no way is set up;
- the text is one segment, ends with `@host #code`, holds no link; nothing logs a code;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- Postmark is proved against a fake `fetch` only: never call the real service, and never read another product's settings;
- the two passkey verify routes stay as they are;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c2-code-engine-senders` (from `net2-step`) · worktree `.claude/worktrees/net2-c2` · dev and e2e port 3242 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c2` · handoff `docs/handoff/78-net2-c2-code-engine-senders.md`.
