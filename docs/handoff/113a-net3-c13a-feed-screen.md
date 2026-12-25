# net3 card 13a: posts in the feed, the screen

Card `docs/specs/network-3-posts/cards/13a-feed-screen.md`, branch `net3-c13-feed` from `net3-step`. "Now" and "Following" draw
people's posts, and the chip "মানুষের পোস্ট" / "People's posts" shows them alone. No migration, no address, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `Signup.posts?: { member }` `src/lib/map/last-place.ts` | made in `src/app/page.tsx`: posts are on, and the reader is signed in. **13b, 14:** what a button on `/` needs |
| `NowView` props `posts`, `member`, `join` | `FeedPane` gives them. **14:** if the heart wants `member`, it is there |
| `LivePost`, `PostCard`: `note` | a line under the name of the page: "You follow" |
| `src/components/now/feed.ts` | the list as plain functions (`withPage`, `goOn`, `readAgain`, `shownParts`), and what the tab remembers (`keepFeed`, `keptFeed`) |
| `li[data-key]` in `NowView` and `NowFirst` | an item by its key; a post's is `post:<id>` |
| `JoinLine`, `EndedLine` `src/components/now/`, `GoneLine` `src/components/posts/` | drawn alike by both copies, and by `PostList` and the feed |

## Checks and what proves them

- **C24, C25** `e2e/net3-feed.spec.ts` (bn and en, 360×740): the order of a day with likes; the card whole; the two copies at the same places
  with the same words, frame by frame; the chip, its reach, off again; the quiet union; "You follow", "Following" and both chips; 54 posts and
  "Show more"; where a list ends; the feed without scripts. **C5** "in the feed at once" is its first test. **C7** delete in the feed. **C36** a post
  hidden meanwhile is out of the list at the next look, the older days too.
- `net3-layout`: 3 screens in two languages. `feed.test.ts` (10), `client.test.ts`, `PostCard.test.ts` (the note).
- With `E2E_POSTS=on`: `net1-first`, `net1-feed`, `net1-following`, `net1-layout`, `net1-suggest`, and `net2-join`, `net2-facebook` (the Join
  line has another place). With posts off: the same of step 1, `net2-join`, `net3-off`. Of step 3 also `net3-post-card`, `net3-post-page`,
  `net3-pages`, `net3-now-api`, `net3-map-sheet` (`PostList`, `PostCard` and `LivePost` were touched). All of it again after `net3-step` was merged in.
- 16 mistakes made on purpose in the code, one at a time: 15 fail a browser test. The 16th (a guard of mine in `Panes`) changed nothing, so the guard went.

## Decided here, not in the plan

- **The Join line.** At the top no height was low enough: the chip takes a second row (52 px), and the second item started 48 px too low in
  English with the line at 53 px. With posts on it stands under "Pages to follow", as a card, wherever that row is (at the top, or after the
  second item for who follows something): it is about the same thing. On "All works", and with posts off, it stays above the list, 53 to 68 px
  instead of 87. `NowFirst` draws it in both cases, so nothing jumps.
- **The row stands between two lists**, no longer inside the second item: a new item there does not draw it afresh, or close a sheet.
- **The line under the heading is one line with posts on** ("The record and people's posts, newest first."). It gives 20 px to the list, and the
  chip does not move under the finger when it is pressed. "30 days" is said where it matters: an empty list, and "Older".
- **The feed is remembered in the tab** (one place, in memory, by reader): Back finds the list, the chips and the place in it at once. What is
  given back is read again whole behind it, and the item at the top edge stays where it is. So does the list when somebody joins with
  the feed open: their own posts can be deleted then.
- **"You follow" stands under the name of the page**, not beside the member's name: nobody follows a member.
- A list that ends for good leads to the chip (the lead's word, after card 12's review). The chip's own list says only that it ends.
- `page.tsx` asks who reads before it draws the feed's first page. A blocked member counts as a member here, as on the four pages.

## Not done, or in doubt

- An opened fold is closed again after Back; the place in the list is right all the same.
- `docs/ARCHITECTURE.md` still says what step 1 built.
- **Reviewer, first:** `NowView.tsx` from "What came back" to "What Back finds here"; then Back on a slow line with the older days open.

## Changed after the review, by the lead

- **"Sign out" clears what the feed remembers** (`onForgetReader` in `feed.ts`): on a shared phone the next member saw the last one's hearts and "Delete" until
  the new answer came, and for good when none did.
- **A late answer after a post leaves a reader who has gone on down the list where they are** (`aside` in `NowView`); only who has stayed is shown the list
  from its start. After 20 seconds without an answer a line says where the post is.
- `underIt` in `feed.ts` holds the rule of "Show more" (a page that was asked for from a list that has started anew since is left out), and has a test.
- "People's posts" with none at all says so: "None in the last 180 days either." The way on from the end of the record's list no longer promises older posts.
