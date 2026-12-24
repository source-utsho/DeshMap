# C5 — First page from the server, wide-screen link

Step: network step 1 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Wave 3, runs beside C6. Starts
after C3 is merged into the step branch.

**Goal.** With the switch on, the first page of the feed arrives as plain HTML from the server
(readable with scripts off), the first screen of `/` stays within its script budget, and a wide
screen has a "ফিড" / "Feed" button that opens the feed as a dialog.

**Checks to make true:** A14, A25 (SPEC §4). Keep A1 and A24 true.

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (A1, A14, A24, A25); PLAN
§2 d; PLAN §4, §5, §8; PLAN "C5"; the handoffs of C1 and C3; ARCHITECTURE "Performance budget" and
"Development"; DESIGN "three panes" (the wide-screen part); the files PLAN "C5" lists under Read.

**Touch:** the files PLAN "C5" lists under Touch. Nothing else without a reason in the handoff.

**Tests first** (PLAN "C5" and §7): `e2e/net1-first.spec.ts`.

**Done means:**
- the spec was written first, failed, and now passes; `pnpm typecheck` passes;
- with scripts off, `/?place=…&pane=stories` shows the first Now items as links to their works;
- when the scripts load, the list does not jump, flash or show twice;
- the script total of `/` and of `/?pane=stories` is each at or under 170 KB, measured the way
  `e2e/map-budget.spec.ts` measures it. That needs a production build: ask nothing, but run it
  only once, at the end, and say the figures in the handoff. If another build is running on the
  box (`pgrep -af 'next build'`), wait for it;
- at 1440 px the Feed button is visible and opens the dialog; at 360 px it is not shown;
- with the switch off: no first page is rendered, no button, and `/` is as before.

**Mind:**
- there is 0.9 KB of script to spare on `/`. `NowFirst` is a server component: links and plain
  HTML only, no client import, no new client import in `page.tsx`;
- the first page is the same data, in the same order, as `/api/now` gives for that place;
- `NowView` logic and `StoriesPane` are out of bounds; `now/Suggestions*` is C6's;
- do not run the full e2e suite: the orchestrator does that at merge.

**Yours:** branch `net1-c5-first-page` · worktree `.claude/worktrees/net1-c5` · dev port 3247 ·
scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/c5` · handoff `docs/handoff/74-net1-c5-first-page.md`.
