# Card 13b — "Post" in the feed

Read [00-build](00-build.md) first. Size M. After card 13a, in the same session. Beside cards 9 and 14; stands
on cards 6 and 7.

**Goal.** The feed has the same "Post" button. The member first says which page the post is for.

**Checks:** C2.

**Read:** PLAN §6 "Card 7" and "Card 13" (the chooser); SPEC C2 and C15; the handoffs of cards 6 and 7;
`FeedPane.tsx` and `src/components/shell/Panes.tsx` (what the pane knows of the map); the search box and
`/api/search` (its answer, its limits); `src/lib/map/home-view.ts`.

**Touch:** new `src/components/posts/PageChooser.tsx`; `PostSheet.tsx` (without a page it starts with the
chooser); `FeedPane.tsx` (the button, in its header); `src/components/join/JoinButton.tsx` and `JoinReturn.tsx`
(below); `compose` words under your marker; new
`e2e/net3-post-entry.spec.ts`; your screen in `e2e/net3-layout.spec.ts`.

**What to make.** The chooser: "Which page is this post for?"; the work or the place on the reader's map first,
as a button that names it; a search for any work, place, office or firm; a result says its kind and enough to
tell two of one name apart. Chosen, the sheet shows the page and a way to choose another; the words stay.

**Mind**
- The feed pane is on `/`: the button's label comes with the pane, the rest is fetched on pointer-down.
- With nothing on the map (the whole country), the search stands first and nothing is offered: no post for
  the country's page by accident.
- Enter chooses only when the list answers the typed words. A slow answer for old words is dropped.
- No result: one line that says so, and that an office or a firm can be found by a part of its name.
- A visitor who joins comes back to the chooser (`do=post` on `/`), and `do` leaves the address; the map's own
  address (its place, its pane) stays as it was.
- **Two readers of one address.** On `/`, step 2's `JoinButton` and `JoinReturn` take `#join=…` out of the
  address before card 6's `member-action` reads it: a second Join sheet, and a tapped like is lost. With
  posts on, both leave an address that carries a `do` alone there (`carriesIntent`), and only there: a page
  with no button of card 6 has nobody else to read it. Card 14's hearts in the feed need this too.
- The focus goes to the chooser's heading, then to the words box once a page is chosen.
- After posting, the feed shows the post first when its page is in the reach. When it is not, the line says
  where the post is, with the way there.

**Tests first:** those of the PLAN block about the entry (each kind of page, a work's entry, the feed), and:
another page chosen after words were typed; a search with no result; a place outside the feed's reach; a
visitor.

**Done means:** your spec passes with `E2E_NET3=1` in both languages at 360×740, and so do cards 6's and 7's;
`net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c13-feed` · worktree `.claude/worktrees/net3-c13` · port 3263 · handoff
`docs/handoff/113b-net3-c13b-feed-post.md`.
