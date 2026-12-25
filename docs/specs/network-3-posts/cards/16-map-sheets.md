# Card 16 — Latest posts on the map's sheets; the budget

Read [00-build](00-build.md) first. Size S. Beside cards 10, 11 and 15; stands on cards 4, 5a and 5b.

**Goal.** A work's and a place's sheet on the map shows its latest three posts. The map itself gains nothing,
and its first load stays within its budget.

**Checks:** C26, C71.

**Read:** PLAN §2 q and u, §6 "Card 16"; SPEC C26 and C71; the handoffs of cards 4 and 5a; `HomeSheet.tsx`
`PlaceBody`, `WorkBody`; `src/app/page.tsx`; `e2e/map-budget.spec.ts`.

**Touch:** new `src/components/posts/MapSheetPosts.tsx` (server); `HomeSheet.tsx`; `src/app/page.tsx`; `posts`
words under your marker; `e2e/map-budget.spec.ts` (a case with the three switches on); new
`e2e/net3-map-sheet.spec.ts`; `e2e/net3-layout.spec.ts`.

**What to make.** "মানুষের সবশেষ পোস্ট" / "Latest posts from people" in both sheets: the bare `PostCard` three times,
the words of each cut after a few lines, and "All posts on this page", which leads to the page's section. With
no post: nothing, not even the title.

**Mind**
- `postsOfPage(ref, { limit: 3 })` of card 4 is the read; `postItems` of card 5a adds the strip.
- Server HTML only: no client part, no word in the client's first bundle.
- The sheet's first view on a phone must not lose what it shows today: the section stands below the
  record's facts and the works.
- One read for the sheet, by the same condition as the page's list, and none on the country's sheet.
- No layer, source, marker or count for posts on the map (compare the map's style with posts off).
- The budget is measured on a production build, once, at the end: `/` for a visitor and for a member, with
  posts off and on, each at most 170 KB. Write the four numbers in the handoff.

**Tests first:** those of the PLAN block, and: a hidden post leaves the sheet at the next request; a long post is
cut, not the page widened.

**Done means:** your spec passes with `E2E_NET3=1` in both languages at 360×740; the budget case passes in
all four settings; `net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c16-map-sheets` · worktree `.claude/worktrees/net3-c16` · port 3269 · handoff
`docs/handoff/116-net3-c16-map-sheets.md`.
