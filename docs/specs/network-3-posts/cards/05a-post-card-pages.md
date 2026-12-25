# Card 5a — The post card and the four pages

Read [00-build](00-build.md) first. Size M. Beside cards 6 and 8; stands on cards 1 to 4. Card 5b makes the
post's own address after it.

**Goal.** Work, place, office and firm pages each show a "Posts" section: people's posts, newest first,
with what the record says under each. A visitor reads all of it without an account.

**Checks:** C19, C20, C21, C29, C33.

**Read:** PLAN §2 q, r, s and §6 "Card 5"; SPEC C18 to C22 and §5; the handoffs of cards 1, 3 and 4;
`src/components/feed/WorkList.tsx` (a first page from the server, then more; focus after "more"); the four
page files where sections and `JumpNav` are built; `PageHeader.tsx` line 47; `docs/DESIGN.md` on cards and
colours (grep).

**Touch:** new in `src/components/posts/`: `PostCard.tsx`, `LivePost.tsx`, `PostList.tsx`,
`PostsSection.tsx`, `OlderPosts.tsx`, `PostMenu.tsx`; new `src/lib/posts/items.ts` (with a test);
`src/app/api/posts/page/route.ts` (answers items); the four page files; `PageHeader.tsx`;
`src/app/globals.css` (the eight mark colours); `posts` words under your marker; `docs/SPEC.md` (the
display-name row, in the words of SPEC §7); new `e2e/net3-pages.spec.ts`, `e2e/net3-post-card.spec.ts`;
`src/lib/posts/neutral.test.ts`; your pages in `e2e/net3-layout.spec.ts`.

**What to make**
- `postItems(views, …)`: `PostView` with its strip. The section, "Older" and the later screens all use it.
  A first request without `next` is the whole list, so its posts are the count: ask `postsCount`, which looks
  at every post there is, only when there is more.
- `PostCard`: the mark and the name; the time; the page it is for, when shown away from that page; the
  words; the photos and where they were taken (C12, C13, the words of §5); the strip; and two slots, `menu`
  and `actions`. With nothing in them it shows the counts of likes and comments as plain text.
- `LivePost` (client): `PostCard` with its slots filled: the menu, and the counts, the comments' a link to the
  post's address. Every screen where scripts run draws posts with it, the feed too. Card 14 makes the
  heart a button there, in one place.
- `PostsSection`: the title with the count, the line of §5 that posts are people's own words, the first 20,
  "আরও পুরোনো" / "Older", and a slot for "Post" (card 7 fills it). With no post: one line that says so.
- `PostMenu`: "Share" and, for the author, "Delete" with a second step. Loaded on the first tap.
- The office and firm header lines of §5 (C19).

**Mind**
- **`PostCard` imports no client component and uses no hook** (`next/link`, which `/` has already, is the one
  exception). On `/` the first feed is server HTML: one client import there would land in the map's first
  JavaScript, which has half a kilobyte left. What
  needs a tap comes in through the slots, and only `LivePost` fills them.
- **Where the section stands.** Before any list that grows by itself as one scrolls (the works of an office
  or a firm): nothing below such a list can be reached. It is the first link of the page's `JumpNav`, with
  the count. On a work's page it follows "Have you seen this work yourself?".
- **The strip on a card.** `stripsOf(views, …)` takes card 4's views as they are, and gives null when the page
  has left the data: then the card shows the title it kept, as plain text, and one line that the page is no
  longer in the record (C30; such posts are only at their own address and on "My page"). An
  address of eight lines is cut to three on a card by CSS, so a screen reader still has it whole. The chip
  "Tender closed" almost matches the strip's background in the light theme: give it an edge there.
- `RecordStrip` is a link and holds a `<p>` for a firm: never inside a link or a paragraph.
- The words keep their line breaks and are text only; a long word without spaces does not widen the page.
- A photo leads to the post's address (card 5b). Give each `img` its size, so nothing jumps, and an `alt`
  that says what is known (a photo by {name}, and the place).
- The mark is decoration (`aria-hidden`), readable in the light and the dark theme, and not one of the
  colours that mean a stage.
- "Older" adds to the list and moves the focus to the first new post; no network gives a line and "Try
  again"; after ten pages one line says the newest 200 are shown here. A refreshed page (a new post) starts
  the list again, as `WorkList` does.
- After "Delete" the post goes, a status line says so, and the focus goes to the next post or the title.
- **Neutral (C29):** `neutral.test.ts` fails when a word key or a prop of `src/components/posts` sums up
  what posts say: a score, a rank, a badge, a count of complaints.

**Tests first:** those of the PLAN block that are about the pages and the card (the address `/p/<id>` is card
5b's), and: a post by "A citizen"; the author's menu against a visitor's; a delete, with its focus; each line
that can go wrong with "Older"; a page with the works list still reaches both.

**Done means:** your specs pass with `E2E_NET3=1` in both languages at 360×740; `net3-off`, `net1-pages`
(`E2E_NET1=1`) and `src/lib/posts` tests pass; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass; look at your
own screenshots of the four pages, empty and with posts, and say in the handoff what you saw.

**Yours:** branch `net3-c5a-post-card` · worktree `.claude/worktrees/net3-c5a` · port 3255 · handoff
`docs/handoff/105a-net3-c5a-post-card.md`.
