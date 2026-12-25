# C12 — Delete and block

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs after C11 (shares `/me`), may run beside C13.

**Goal.** `deleteAccount`, its address and its screen; refused marks.

**Checks to make true:** B19, B20 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 p; Risks 7, 12; PLAN "C12" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C12" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C12" and PLAN §7 name for B19, B20: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- the table of decision p holds row by row; the locked details and the stored position are gone;
- delete while blocked, then join again by each way: refused after the proof; `app.refused_mark` holds marks only;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- `setBlocked` itself is not changed;
- your integration tests delete rows: only rows your test made, on the test database;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c12-delete-block` (from `net2-step`) · worktree `.claude/worktrees/net2-c12` · dev and e2e port 3247 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c12` · handoff `docs/handoff/88-net2-c12-delete-block.md`.

## From the review of part a (25 December 2026): part b does these first

No blocker and no major. Four small things, in `src/lib/auth/delete.ts` and its test:

1. A follow added at the same moment can outlive the account: the follow code serialises on the advisory lock
   `follow:<accountId>` (`src/lib/follow/store.ts`) and `deleteAccount` does not take it. Take
   `pg_advisory_xact_lock` on the same key before the follow delete, with a test.
2. The delete of pending codes (`app.login_code`) has no test: insert one row for the account's mark and check
   it is gone, and that another mark's row stays.
3. `app.refused_mark.reason` copies the moderator's free text (up to 500 characters). Store a fixed word
   (`blocked`) instead, so no name a moderator typed can end up there.
4. Say in the handoff that after deletion the items sit on an identity no device holds, so "block this author"
   on them reaches nobody; C13 says the same in the console notes.
