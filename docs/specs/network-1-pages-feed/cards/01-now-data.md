# C1 — Switch, Now data and API

Step: network step 1 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Wave 1, runs beside C2.

**Goal.** The switch exists and is off. With it on, `/api/now` and `/api/now/following` answer with
correct, folded, paged events written from the record. No screen changes.

**Checks to make true:** A3, A5, A7, A9, A10, A11, A13, A24, A26 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4, §5, §7; PLAN §2 a, b, c, i;
PLAN §3, §4, §5; PLAN "C1"; ARCHITECTURE "Lists and `/api/feed`" and "Development"; the files PLAN
"C1" lists under Read.

**Touch:** the files PLAN "C1" lists under Touch. Nothing else without a reason in the handoff.

**Tests first** (PLAN "C1" and §7): `src/lib/switches.test.ts`, `src/lib/now/rules.test.ts`,
`src/lib/data/now.int.test.ts`, `e2e/net1-off.spec.ts`, `e2e/net1-api.spec.ts`.

**Done means:**
- those tests were written first, failed, and now pass; `pnpm typecheck` passes;
- with the switch unset, `/api/now` answers 404 and nothing a visitor sees has changed;
- the build log shows `/`, `/w`, `/place`, `/firm`, `/office` are rendered per request (PLAN §5
  risk). Check this from the route code and Next's docs; do **not** run `pnpm build`;
- the handoff gives the timings you measured for one upazila, one district and the country.

**Mind:**
- the test database is shared with other sessions that are running now. "Following writes nothing"
  must count rows that belong to this test's own ids, never whole tables;
- `due` uses `overdue = true` (SPEC A3 as corrected);
- no `etl/`, no `pub` schema change, no `FOLLOW_KINDS` change (that is C2), no screen;
- do not run the full e2e suite or a build: the orchestrator does that at merge.

**Yours:** branch `net1-c1-now-data` · worktree `.claude/worktrees/net1-c1` · dev port 3241 ·
scratch `/tmp/claude-1000/-home-deshloop/44a11a3f-a8ce-4774-8088-b87587783b07/scratchpad/c1` ·
handoff `docs/handoff/70-net1-c1-now-data.md`.
