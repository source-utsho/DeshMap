# Card 13a — Posts in the feed: the screen

Read [00-build](00-build.md) first. Size M. The same session then builds card 13b. Beside cards 9 and 14; stands
on cards 5a and 12.

**Goal.** The feed shows people's posts among the record's items, and a chip that shows posts only.

**Checks:** C25.

**Read:** PLAN §2 d and q, §6 "Card 13"; SPEC C24 and C25; the handoffs of cards 5a and 12; `NowView.tsx`;
`NowFirst.tsx`; `ReachRow.tsx`; `FeedPane.tsx`; `src/lib/now/client.ts`; `src/lib/now/follow-mark.ts`;
`e2e/net1-first.spec.ts`.

**Touch:** `NowView.tsx`, `NowFirst.tsx`, `ReachRow.tsx`, `FeedPane.tsx` (the `posts` words, brought with its own
code), `src/lib/now/client.ts`, `src/lib/now/follow-mark.ts` with its test; `now` words; new
`e2e/net3-feed.spec.ts`; your screens in `e2e/net3-layout.spec.ts`.

**What to make**
- A post item in `NowView` with `LivePost`, and in the server's copy `NowFirst` with the bare `PostCard`. Both
  copies stand in the same places on screen, as `net1-first` holds them today.
- The chip "মানুষের পোস্ট" / "People's posts" beside "Following". With it, posts only; the reach still counts.
- "You follow" on a post whose page, work, office, firm or place is followed.

**Mind**
- **The map's first JavaScript does not grow.** `NowFirst` is part of the map's page: import no client part
  there beyond what it has. Measure `/` with the production build's budget test at the end, once.
- What only scripts can work is marked `data-needs-script` in `NowFirst`.
- **The feed already jumps with sign-up on** (found by card 1). `FeedPane` puts step 2's Join line above the
  list only when its script runs, 87 px high, and `NowFirst` does not draw it: with `E2E_POSTS=on`,
  `net1-first` "no jump" fails and `net1-layout` finds one item on the first screen instead of two. Draw the
  line in `NowFirst` too, for whoever would get it, and low enough for a second item to show. Its words
  stay.
- No post in the reach with the chip on: one line that says so, and the wider reach offered, as the thin
  feed does.
- Taking a chip off gives back the list as it was, scrolled where it was.
- After a like, a comment or a new post elsewhere, order never changes: it is the time only.
- A post opens at its own address; coming back, the feed is where it was. A post deleted there (its id is in `deletedHere()`,
  `components/posts/list.ts`) is not drawn again.
- Card 12 left a filter on `'post'` in `NowView` (`list`) and `NowFirst`: both pass over posts until you take it out. The
  first answer in the page's HTML holds them already.
- The chip is `posts=1` on `GET /api/now` and `{ posts: true }` on `POST /api/now/following`. Its answers say nothing of
  `thin`, `wider` or `fallback`: when they are empty, offer the next reach yourself.

**Tests first:** those of the PLAN block that are about the list, the chip and the mark, and: an empty chip in a
quiet union; "Show more" across a page with posts; the feed without scripts still reads the post.

**Done means:** your spec passes with `E2E_NET3=1` in both languages at 360×740; `net1-first`, `net1-feed` and
`net1-following` pass with posts off, and with posts on (`E2E_POSTS=on`); `net3-off` passes; the budget test
passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c13-feed` · worktree `.claude/worktrees/net3-c13` · port 3263 · handoff
`docs/handoff/113a-net3-c13a-feed-screen.md`.
