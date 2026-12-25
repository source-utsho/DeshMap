# C13 — Console counts, Privacy and Terms

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs beside C11 and C12 (different files).

**Goal.** Counts on the moderator's console; the Privacy and Terms parts, with a linkable `/privacy#delete-account`.

**Checks to make true:** B23, B24 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN "C13"; Risks 6, 7, 17; SPEC §5 and §8; PLAN "C13" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C13" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C13" and PLAN §7 name for B23, B24: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- the console's HTML holds no `@`, no 11-digit number, no mark, no locked value, no coordinate; it shows that the preview sender is on;
- Privacy says what is asked, that it is kept locked and why, that nobody is shown it, what the sending services see, and keeps what C8 wrote about positions;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- Privacy and Terms stay behind the preview gate;
- the legal wording is plain and true; a lawyer reads it before the public does, so mark nothing as final;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c13-console-legal` (from `net2-step`) · worktree `.claude/worktrees/net2-c13` · dev and e2e port 3248 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c13` · handoff `docs/handoff/89-net2-c13-console-legal.md`.

## From the review of C12 part a (25 December 2026)

After an account is deleted its approved items sit on an identity no device holds: "block this author" on such
an item reaches nobody, and the console's "author blocked" mark reads false even when the person was blocked
before deleting (their ways are refused through `app.refused_mark`). Say this in one line where the console
shows the author of an item, in `bn` and `en`.
