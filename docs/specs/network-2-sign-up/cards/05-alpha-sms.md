# C5 — Text provider adapter: Alpha SMS

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs beside C4.

**Goal.** `send/alphasms.ts`: one `fetch`, form body, the key never in an address or a log line; `balance()` for the console.

**Checks to make true:** (B4 on the live server, once the owner has the account) (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 g; the facts file `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/sms-facts.md`; PLAN "C5" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C5" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C5" and PLAN §7 name for (B4 on the live server, once the owner has the account): written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- each documented answer shape maps to ok, refused or failed; a time-out of 8 s is failed;
- the test proves the key is in the body and in no address, and that a failure logs only the error number;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- never call the real service: there is no account yet. A fake `fetch` only;
- touch `send/index.ts` by one line; C4 does not touch it;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c5-alpha-sms` (from `net2-step`) · worktree `.claude/worktrees/net2-c5` · dev and e2e port 3245 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c5` · handoff `docs/handoff/81-net2-c5-alpha-sms.md`.
