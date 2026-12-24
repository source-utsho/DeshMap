# C3 — Feed pane

Step: network step 1 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Wave 2, runs beside C4. Starts
after C1 and C2 are merged into the step branch.

**Goal.** With the switch on, the foot rail's first word is "ফিড" / "Feed", the pane opens on
"এখন" / "Now" and shows events from `/api/now`, and "সব কাজ" / "All works" is today's list,
unchanged. With the switch off, nothing a visitor sees has changed.

**Checks to make true:** A1, A2, A4, A6, A8, A12 (SPEC §4). Keep A24 true.

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §3, §4, §5; PLAN §2 c, d;
PLAN §4, §5; PLAN "C3"; the handoffs of C1 and C2 (what the API really returns); DESIGN "three
panes", "Stories" and "Words"; ARCHITECTURE "i18n" and "Development"; the files PLAN "C3" lists
under Read.

**Touch:** the files PLAN "C3" lists under Touch. Nothing else without a reason in the handoff.

**Tests first** (PLAN "C3" and §7): `src/lib/now/follow-mark.test.ts`, `src/lib/now/words.test.ts`,
`e2e/net1-feed.spec.ts`.

**Done means:**
- those tests were written first, failed, and now pass; `pnpm typecheck` passes;
- `e2e/net1-off.spec.ts` and `e2e/panes-stories.spec.ts` still pass with the switch off;
- screenshots of the pane at 360×740 in Bangla and English are in your scratch folder: Now with
  items, a folded item open, the thin-feed line, the Following chip with and without follows;
- every new string is in `bn` and `en`; no word for late, delayed, failed or abandoned anywhere.

**Mind:**
- the first screen of `/` has 0.9 KB of script to spare. `FeedPane` and everything under it load
  lazily; nothing new is imported by `page.tsx`, `HomeShell` or `Panes` at the top level; the
  `now` words are not added to `CLIENT_NAMESPACES`. Run `e2e/map-budget.spec.ts` only if the
  orchestrator says the box is free for a build; otherwise say in the handoff that it was not run;
- `FeedPane` props are final in this card (`{ view, first? }`), so C5 need not change it;
- `Suggestions` is a stub that renders nothing (C6 fills it);
- an item shows nothing the work page does not show, and never an official's name, phone or email;
- `StoriesPane`, `/api/stories` and the four pages are out of bounds (the pages are C4's);
- do not run the full e2e suite or a build: the orchestrator does that at merge.

**Yours:** branch `net1-c3-feed-pane` · worktree `.claude/worktrees/net1-c3` · dev port 3243 ·
scratch `/tmp/claude-1000/-home-deshloop/44a11a3f-a8ce-4774-8088-b87587783b07/scratchpad/c3` · handoff `docs/handoff/72-net1-c3-feed-pane.md`.
