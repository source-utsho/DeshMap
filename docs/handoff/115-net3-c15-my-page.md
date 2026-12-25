# net3 card 15: "My page" lists what a member posted and was told; a way to it on every screen

Card `docs/specs/network-3-posts/cards/15-my-page.md`, branch `net3-c15-my-page` from `net3-step`. Behind `postsLive()`. No migration, no new
dependency. Two new addresses: `GET /api/posts/mine?cursor`, `POST /api/posts/notices { seen: [ids] }`.

## Names the next cards use

| Name | One line |
|---|---|
| `addNotice(tx, { accountId, kind, postId, commentId?, rule?, note? })` `src/lib/posts/notices.ts` | cards 19, 21, 25, 29: tells a member, inside the act's own transaction, which must be one of `quietly`; `accountId: null` (has left) tells nobody |
| `unseenCount`, `markSeen(accountId, ids)`, `myPage()` same file | `myPage()` is `{ news }` for a member; null, and no query, for a visitor |
| `ownPosts(accountId, { cursor?, only? })` `read.ts`; `ownItemList`, `myPosts` `items.ts` | a member's own posts and comments in every state, each with its notices |
| `RULE_KEYS`, `isRuleKey` `src/lib/posts/rule-keys.ts` | card 17's file, made now: `removed_rule` and `rule` hold these six keys, `posts.rule.<key>` their words |
| `<MyPageLink t news words?>` | the link; no hook in it, so it is server HTML on the map |
| `<OwnState>`, `<Told>` `OwnParts.tsx`; `Item` in `MyPosts.tsx` | the state and the notices in words; card 27's message box goes into `Item`, under `Told` |
| `<OlderPosts ask>`, `Listed<T>` `list.ts`; `seedNotice` `testing.ts` | "Older" for any list; a notice for a test |
| `onForgetReader(forget)`, `forgetReader()` `src/lib/posts/forget-reader.ts` | whatever remembers something of the reader in this tab registers there; "Sign out" and leaving call it, and load none of that code |
| `crowded(controls)` in `e2e/net3-layout.spec.ts` | fails when words stand out of a control, or a control is covered at an edge |

## Checks and what proves them

- **C27** `net3-my-page` (9 tests, bn and en, 360×740): every state, a gone record, a removed one with its rule; the mark on the map, three sheets,
  two pages and the feed, gone after "My page" showed it, also by Back and in another tab; a plain fetch, a prefetch and a tab nobody looks at do not
  clear it; a lost write leaves it; a visitor has no link; nothing yet; 21 posts; a new notice of an old post stands first, whole; the list's code does not come.
- `notices.int`, `read.int` (5 new), `notices.test` (no query for a visitor), `OwnParts.test` (every state, rule and kind in both languages).
- **C69** `net3-layout`: 7 screens, bn and en. **C70** `net3-off`, unchanged. Both addresses are in `net3-requests`. 14 mistakes made on purpose: each fails a test.
- **C71** first-load JavaScript on a production build, posts on and off, visitor and member alike: `/` **169.73 KB** of 170, the same as `net3-step` at
  1a0dce8 without this card; `/me` **172.90 KB** (limits 173, 175). The step alone had 173.76 KB on `/me`, over its limit: see `forget-reader.ts`.
- Every step 3 spec passes against a build at 360×740, and step 2's account and leaving specs with posts off and on.

## Decided here, not in the plan

- **One's own list has no end.** C73 keeps others from collecting posts; here a member must find what to delete (C7).
- **What is new stands first**, under "New for you", whole, however old the post; it stays there while the page is open. A notice whose post is gone, or
  about a report they made, stands there too, and later under the list (the newest 20).
- Of a removed post or comment neither the words nor the photos leave the server: its page, time, rule and notices do, with the moderator's note.
- A comment under a post that is closed says that nobody sees it, and does not name the page.
- Seen: by ids (100 at most), once the page is in front of somebody. On leaving, the router is asked to refresh, so Back shows no old mark.
- `report_decided` without a `rule` reads "kept", with one "removed": card 25 or 21 must write it so.
- Posts stand first on `/me`, with a link down to the account. With posts on, pins and site checks are "Sent for the map" (they go on),
  everything else "Sent before posts"; each only when there is any.
- At 360 px the bar holds all four because "Back to the map" loses its words, whole, where there is no room (`BackToMapLink tight`); its name for
  a screen reader stays. In a place's sheet the link stands at the end of the money line: the row of buttons is full. For members alone that line is 8 px higher.
- The empty list's way to the feed loads the page anew: the panes read the address before a soft navigation has changed it.
- `/me` loads the list as code of its own (`MyPostsLazy.tsx`): imported directly it cost everybody 19 KB (190.3), signed out and with posts off too.
  When that code does not come, the list stays as the server drew it, the account works, and the code is asked for every 4 seconds. Until then the
  list's buttons do nothing and **no line says so**, though rule 8 of `00-build.md` asks for one: `/me` has no room for it (C71), and the feed does the same.
- "Sign out" had begun to load the posts' code (reviews of cards 5b, 7, 14), for everybody on `/me`: now it only calls `forgetReader()`.
- In the feed's head stand the tabs, "Post" (13b), this link. Its sign reaches into the margin: in Bangla the three needed 368 of 360 px. 8 px are spare.
- What a member deletes on "My page", a comment too, also leaves the lists of this tab and the pages kept for reading offline. `/me` itself was never kept.

## Not done, or in doubt

- "You can write to the moderator once" is said with `removal_asked`; the box is card 27's. No card writes a notice yet: only tests do.
- A post in "New for you" keeps the old name on its card when its author changes the name on the same page, until the page is read again.
- **Found in step 2, not mended here:** when the code of `WaysPanel` (`AccountPanel.tsx`) does not come, all of `/me` is the error page.
- 0.27 KB are left on `/` and 0.10 KB on a signed-out `/me`: the next card that adds to either must measure first.
- Not run: the e2e specs that are neither step 3's nor step 2's account ones (but `map-journeys` passes on a phone, before the last two merges).

**Reviewer, first:** `/me` as a member with a hidden post (`seedNotice`), then Back; and `/?place=U-166` at 360 px in Bangla.

## Changed after the review, by the lead

- **Back shows no old mark, and nothing is asked for in vain** (`MyPosts.tsx`): the other screens are asked for again only when the reader has left
  "My page" **and** the server knows what was seen **and** there is a connection; an answer that comes after leaving does it too. Before, a slow or
  lost answer left the mark on the page that Back shows, and without a connection the refresh put the error page in its place.
- **A comment goes with its post** (`goneWith`): when a member deletes a post on "My page", their own comments under it leave the list, "New for you"
  and "Older" at once, and the focus goes to the next thing that stays.
- **More than a hundred new notices** are said to be seen in parts of `MAX_NOTICES` (now in `types.ts`). Before, the 101st made the whole request fail,
  and the mark never went.
- **`POST /api/posts/notices` stops reading at the limit** (`readJson`), as the step's other addresses do; `net3-requests` sends 300 KB too much to every
  address that takes a JSON body, and each says 413.
- **Larger letters** (`ui/Folding.tsx`, `PostButton folds`, `BackToMapLink tight`): "Post" in the feed and "Back to the map" lose their words, whole, where
  there is no room, and stay 44 px high and wide; checked at 360 and 320 px with letters of 100, 125 and 150 %, in both languages.
- **"Older" stays open** after a look at a post and Back (`keepOwn`, `keptOwn`; forgotten at "Sign out"), as on every other list of posts.
- **When the list's code does not come** it is asked for after 4, 8, 12 … seconds, only while somebody looks and there is a connection, and now a line says
  so (`posts.mine.asleep`). "`/me` has no room for it" above is no longer so.
- **When one's posts cannot be read** the page says so (`posts.mine.failed`) and the account below works. Before, a line of nothing.
- **What was removed can be deleted too** (C7, "at any time"): the words and photos then leave DeshMap's database as well. One question,
  `DeleteQuestion.tsx`, for posts and comments.

**First load** on a production build: `/` 169.73 KB of 170, `/me` 172.97 KB of 173.
**Limits:** at 320 px with letters of 150 % neither row has room to spare. 17 breaks made on purpose, each found by its own test; four checks had to be
made sharper first, and one of them showed that the line about the sleeping list was never in sight (React adds no attribute to an element it finds).
