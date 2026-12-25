# Card 15 — My page and the way to it

Read [00-build](00-build.md) first. Size M. Beside cards 10, 11 and 16; stands on cards 4, 5a, 5b, 13a and 14.

**Goal.** "My page" lists what the member posted, in every state, and what they were told. Every screen has a
way to it, with a mark when something there is new.

**Checks:** C27.

**Read:** PLAN §3 (`member_notice`), §4 (the "My page" rows), §6 "Card 15"; SPEC C27, C30, C36, C56, C62; the
handoffs of cards 1, 4 and 5a; `src/app/me/page.tsx`; `PageFrame.tsx`; `HomeSheet.tsx` (`CountryBody`,
`PlaceBody`, `WorkBody`); `FeedPane.tsx`; `src/app/page.tsx` where `signup` is made.

**Touch:** new `src/lib/posts/notices.ts` with integration tests; `src/lib/posts/read.ts` (one function: a
member's own posts and comments, for that member only); new `MyPosts.tsx` and `MyPageLink.tsx`;
`src/app/me/page.tsx`; `PageFrame.tsx`; `HomeSheet.tsx`; `FeedPane.tsx` and `src/app/page.tsx` (a `me` flag);
`posts` words under your marker; new `e2e/net3-my-page.spec.ts`; `e2e/net3-layout.spec.ts`.

**What to make**
- "My posts and comments": newest first, 20 at a time; each with its page and its state in words: public;
  waits until a moderator has looked; hidden until a moderator looks; removed, and by which rule. A gone
  record says so. Under a post, what the member was told about it.
- `addNotice`, `unseenCount`, `markSeen` for one account. The kinds stand in PLAN §3; part 2 writes them, and
  their words are yours.
- `MyPageLink`, "আমার পাতা" / "My page", for a signed-in member on every screen: the page frame, the map's sheet,
  the feed's header. A mark, not a number, when a notice has not been seen; the mark is said in words too.

**Mind**
- A visitor sees no link and costs no query: read the account only when the session cookie is there.
- **The map's first JavaScript does not grow**: the link is server HTML; the feed gets the flag as a prop.
- The frame's bar at 360 px already holds the way back, "Following" and the language. The link has 44 px, and
  nothing wraps or is cut in Bangla.
- Opening "My page" marks the notices seen, after they are shown, once, by a write the page makes itself: a
  link checker or a prefetch must not clear them.
- A removed post shows its line and the rule, not its photos. The words `posts.hidden`, `removed`, `waiting` and `onlyYou`
  are there already; `postAt(id, { lang, t })` in `items.ts` is one post as its author may see it.
- The list is the member's alone: no address takes an account id.
- Today's list of contributions on the page stays below, as "Sent before posts" only when there are any.
- Not here: the message to the moderator (card 27), the reports made (card 25), the choice on leaving (card 32).

**Tests first:** those of the PLAN block, and: every state and every kind of notice in both languages; the mark
gone in another tab after a reload; prefetch does not clear it; a member with nothing yet gets one line and a
way to post; 21 posts.

**Done means:** the integration tests pass; your spec passes with `E2E_NET3=1` in both languages at 360×740;
step 2's `net2-account` and `net2-me-budget` pass (`E2E_NET2=1`); `net3-off` passes; `pnpm typecheck`,
`pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c15-my-page` · worktree `.claude/worktrees/net3-c15` · port 3268 · handoff
`docs/handoff/115-net3-c15-my-page.md`.
