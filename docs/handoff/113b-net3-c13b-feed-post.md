# net3 card 13b: "Post" in the feed

Card `docs/specs/network-3-posts/cards/13b-feed-post.md`, branch `net3-c13-feed`, after 13a; cards 7, 14 and 16 are merged in.
"Post" stands beside "Now" and "All works". It belongs to no page there, so its sheet begins with "Which page is this post
for?". No migration, no address, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `PageChooser.tsx` `ChoosePage`, `page-results.ts` | the question, then `PostSheet` for the page. A chunk of its own: a page of the record never loads it |
| `PostButton`: `page?`, `near?`, `onPosted?(id, page)` | without a page the sheet asks for it, and offers `near` first. `onPosted`: everybody can see the post now (not for one that waits for a moderator) |
| `PostSheet`: `toWords`, `onAnother` · its frame gives `onTitle(line or null)` | the words box takes the focus; "Another page"; a part of the sheet takes the title over, with the focus |
| `PostDraft.turnTo(page)`, `pageOfWords()` | the page these words are for. **9:** photos in the same draft stay too when another page is chosen |
| `PostPage` | now in `src/lib/posts/types.ts`; `PostSheetLazy` gives it on |
| `Signup.posts`: `near`, `label`, `lead` | made in `src/app/page.tsx`: the work and the place open on the map, named as on their own pages, and the button's words |
| `LivePostLazy`, `PlainPost` | `LivePost` for a screen on `/`: until its code is there the same post stands there without its menu, with a heart that is a picture. The server's copy of the feed is `PlainPost` too |
| `JoinButton`, `JoinReturn`: `besidePost` | in the feed with posts on: an address with a `do` in it is not theirs |
| `NowView`: `posted` · `holds(feed, id)` in `feed.ts` | the reader's new post: is it in this list, and if not, the line |

## Checks and what proves them

- **C2** `e2e/net3-post-entry.spec.ts`: 16 tests, 8 of them the same 4 in bn and en, 360×740: the question with the place on the map, or the work and
  the place; the post first in the feed and in view; a firm by a part of its name, told from others by its address; the line for a post elsewhere, and
  under "Following"; nothing found; the whole country; another page after the words; Enter and slow answers; the feed that cannot be read again; a post that waits; a visitor by a code and by Facebook,
  back at the question, and signed out meanwhile back at the page and the words; made-up addresses; "Post" on each of the four kinds of page (C15).
- `net3-join-action`: 2 cases more, a heart in the feed by a code and by Facebook: one like, no second Join sheet.
- `net3-feed`: "Post" and every word of a post stand at the same place in the server's copy, in the live list, and once the heart is there; the
  heart's code does not come. `net3-layout`: 5 screens. `feed.test.ts`, `page-results.test.ts`, `post-draft.test.ts`.
- 21 mistakes made on purpose, one at a time: 20 fail a browser test. The 21st, `JoinReturn` reading a `do`, changes nothing today, as
  "Post" reads the address before it. I left the guard in, for the order of two effects is no promise.
- On the merged branch: types, lint, 2,412 unit tests. `E2E_NET3=1`: `net3-post-entry` 16; `net3-post-sheet`, `net3-join-action` 63; `net3-feed`,
  `net3-comments-likes`, `net3-post-card`, `net3-post-page`, `net3-pages`, `net3-map-sheet`, `net3-now-api` 95; `net3-layout` 61. `net1-first`, `-feed`,
  `-following`, `-layout`, `-suggest` 46 with posts on, 46 off. `net2-join`, `net2-facebook` 37 with posts on; off, with `net3-off`, 46.
- One production build: the first JavaScript of `/` is 169.56 KB of its 170, for a visitor and a member, posts on or off, and the same at the feed's own address
  (`map-budget`, `net1-first`). Card 16 measured 169.32. None of the code of 13a or 13b is in those files; the list of parts that can be fetched grew.

## Decided here, not in the plan

- **After a post the feed turns to "Now" and to its start,** reads the list again behind the sheet, and scrolls just so far that the post (or the
  line) is in view whole. The line also comes when the list could not be read again. A chip, another reach or another place takes it away.
- **What is offered is fixed when the sheet opens;** the map may move behind it.
- **Closed with words in it,** the sheet comes back with them and their page; closed without, it asks again. "Another page" forgets the page
  and keeps the words. Words that waited for Facebook know their page's name, so nobody is asked twice.
- Works, places, firms and offices are found by the map's own search and drawn by its own rows; Enter takes the first.
- **A sideways drag in a sheet of the feed moved the panes behind it,** to the map. `Panes.tsx` leaves a `<dialog>` alone now. That mends the
  Join sheet and "See all" of steps 1 and 2 too, with posts off as well.
- The heart's code is asked for by the first post that is drawn, tried again by itself when the connection is back.

## Not done, or in doubt

- A tap on the heart in the first moment, while it is a picture, is lost.
- On a phone a long list of answers takes the search box out of view; it scrolls back.
- **For card 14:** "a like that was refused" in `net3-layout` fell now and then: the service worker had taken the page over, and `page.route` never saw
  the request. It is kept out of that spec now. `net3-comments-likes` holds requests back too, with the worker on.
- **Reviewer, first:** `seek` and `own` in `NowView.tsx`; then `Choose` in `PageChooser.tsx` with "another page after the words are written".

## Changed after the review, by the lead

- In the chooser the box to search in stays in reach over a long list of answers; one long word no longer makes the sheet scroll sideways.
- Two rules that no test held have one now: the places on offer are those of the moment the question was asked, though the map moves behind it; and the
  line that says where a post is goes when another reach is chosen.
- `net3-join-action`: its clean-up no longer fails where a test is not run (the desktop project).
