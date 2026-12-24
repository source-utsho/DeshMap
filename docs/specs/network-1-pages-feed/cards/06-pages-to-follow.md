# C6 — Pages to follow, layout pass

Step: network step 1 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Wave 3, runs beside C5. Starts
after C3 and C4 are merged into the step branch.

**Goal.** The feed has a row "অনুসরণ করার পাতা" / "Pages to follow" with real pages near the
place, each with a reason made of record numbers; "সব দেখুন" / "See all" lists them by kind. Every
screen of this step passes at 360 px.

**Checks to make true:** A20, A21, A22, A23 (SPEC §4). Keep A26 true for the new address.

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (A20–A23, A26); PLAN §2 h;
PLAN §4; PLAN "C6"; the handoffs of C3 and C4; ARCHITECTURE "Lists and `/api/feed`" and
"Development"; the files PLAN "C6" lists under Read.

**Touch:** the files PLAN "C6" lists under Touch. Nothing else without a reason in the handoff.

**Tests first** (PLAN "C6" and §7): `src/lib/now/suggest-pick.test.ts`,
`src/lib/data/suggest.int.test.ts`, `e2e/net1-suggest.spec.ts`, `e2e/net1-layout.spec.ts`.

**Done means:**
- those tests were written first, failed, and now pass; `pnpm typecheck` passes;
- the row is on top when nothing is followed and after the second item otherwise; it shows up to
  six pages; one tap follows a page and the next one takes its place;
- every reason line is a number from the record (works, contracts, value), never "popular" or
  "trending", and never a count of people;
- `/api/now/suggest` answers only with the switch on, to the site's own pages, at most what the
  row and "See all" need, with a rate limit and a private cache header;
- at 360×740, in Bangla and English: the feed pane, the four page headers and `/following` have no
  sideways scroll and every control is at least 44 px; screenshots are in your scratch folder;
- `bn` and `en` have the same keys in every namespace this step added.

**Also in this card (from the review of C3):**
- at 360×740 the feed's heading, sub-line and reach chips take the top 40% and one item fills the
  rest. Tighten the heading block and the item card (spacing and type steps that exist already, no
  new tokens) so that two items are at least partly on the first screen, every control stays 44 px
  and the card still reads as a sentence. Screenshot before and after, bn and en;
- `NowView`: a place whose first answer has no items. After "Older" the wider-area fallback must
  go when older items arrive, and the "Earlier news" heading must not show with nothing under it.
  Write the failing e2e (or unit) case first. Touch only that logic in `NowView`: C5 is changing
  how `NowView` gets its first page at the same time, so keep your edit small and local.

**Mind:**
- a suggested office or firm page is offered because of its records near the place. Nothing about
  a firm reads as praise or blame;
- a layout defect you find in C3's or C4's screens: fix it if it is a class or spacing change in
  their component; anything larger goes in the handoff, not in this card;
- the Now query and the page headers' content are out of bounds;
- do not run the full e2e suite or a build: the orchestrator does that at merge.

**Yours:** branch `net1-c6-pages-to-follow` · worktree `.claude/worktrees/net1-c6` · dev port 3248 ·
scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/c6` · handoff `docs/handoff/75-net1-c6-pages-to-follow.md`.
