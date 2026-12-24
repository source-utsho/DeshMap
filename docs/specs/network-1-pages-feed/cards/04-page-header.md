# C4 — Page header and follower count

Step: network step 1 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Wave 2, runs beside C3. Starts
after C2 is merged into the step branch.

**Goal.** With the switch on, the work, place, office and firm pages share one header: name, facts
line, the record line, Follow and Share, and a follower count once it reaches 5. With the switch
off, the four pages are exactly as today.

**Checks to make true:** A15, A16, A17, A18 (SPEC §4). Keep A24 true.

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (A15–A18), §5; PLAN §2 f, g;
PLAN §5; PLAN "C4"; the handoff of C2 (the office follow kind); DESIGN "Components"; ARCHITECTURE
"Follow, alerts and offline" and "Development"; the files PLAN "C4" lists under Read.

**Touch:** the files PLAN "C4" lists under Touch. Nothing else without a reason in the handoff.

**Tests first** (PLAN "C4" and §7): `src/lib/follow/count.test.ts`,
`src/lib/follow/count.int.test.ts`, `e2e/net1-pages.spec.ts`.

**Done means:**
- those tests were written first, failed, and now pass; `pnpm typecheck` passes;
- the four existing page specs (`e2e/*-page.spec.ts`) still pass with the switch off;
- screenshots of the four headers at 360×740 in Bangla and English are in your scratch folder;
- the office and firm record lines read exactly as SPEC §5 gives them.

**Mind:**
- the count is the number of signed-in accounts that follow the page. Below 5 nothing is shown: no
  "0 followers", no empty space kept for it. Never show who follows;
- the test database is shared with other sessions: count tests use ids of your own and remove only
  your own rows;
- no official's name in any header; the firm header says nothing that reads as a judgement;
- everything under the header, and the `/` route, are out of bounds (`/` is C3's);
- do not run the full e2e suite or a build: the orchestrator does that at merge.

**Yours:** branch `net1-c4-page-header` · worktree `.claude/worktrees/net1-c4` · dev port 3244 ·
scratch `/tmp/claude-1000/-home-deshloop/44a11a3f-a8ce-4774-8088-b87587783b07/scratchpad/c4` · handoff `docs/handoff/73-net1-c4-page-header.md`.
