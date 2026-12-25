# net3 card 6: a visitor joins, then goes on

Card `06-join-first.md`, branch `net3-c6-join-first`. All behind `postsLive()`. No migration, no new dependency. The post sheet is a stand-in.

## What the next cards use

| Name | One line |
|---|---|
| `PostButton` `{ page, member, label, lead, variant?, className? }` | `member`: whether the reader is signed in, never their name (changed after the card, see below) · `label`, `lead`: `t('compose.post.button')`, `t('compose.lead.post')` |
| `useMemberAction({ member, intent, lead, run, preload? })` `posts/member-action.tsx` (`.tsx` for a lint rule) | gives `opener`, `reach`, `tap`, `busy` for the button, and `joinSheet` to put beside it |
| `focusBack(opener)`, same file | when a sheet of yours closes: with a fragment in the page's address Chrome drops the focus a moment later |
| `PostSheetLazy`, `preloadPostSheet`, `PostSheetProps` | card 7 puts the real sheet behind these names |
| `src/lib/posts/intent.ts` | `?do=…`, this tab's memory of the tap (30 minutes), and the whole rule in one function, `arrivalOf` |
| `JoinSheet`: `lead`, `address` | why, over the first step alone · where the sheet's own history entry stands |

`do` is only ever in the history entry that the Join sheet takes for itself. The page's own entry never has it, so every way of
closing drops it. A page that opens with a `do` takes it out of the address, once for all its buttons, and then:

| This tab made the same tap | Reader | `#join=` | Then |
|---|---|---|---|
| no | anybody | any | nothing. But a visitor with `name`: the server is asked, and only a browser in the middle of joining gets the name step, with nothing after it |
| yes | visitor | any or none | the Join sheet, with the line of that answer |
| yes | member | `done` | goes on |
| yes | member | another answer | nothing |
| yes | member | none: loaded again meanwhile | goes on, but never gives a like |

## Checks and what proves them

- **C1** `net3-join-action`, 23 tests: by code and by Facebook ("done", "no" and again, a new account), bn and en; nine addresses this
  tab did not make, for a member and for a visitor; another work, a second tab; loaded again before and after the sign-in; every way
  to close; no `sessionStorage`; two buttons. The rules alone: `intent.test.ts`, `member-action.test.ts`.
- **C2, C67** the last test of that spec, and two screens in `net3-layout`. 33 mistakes made on purpose in `intent.ts`, `member-action.tsx` and `join-client.ts`, one at a time: each fails a unit test.
- Posts off: the old and the new `ContributeEntry` give the same tree and markup (12 cases, not kept); `net3-off`, both ways.

## Decided here, not in the plan

- **"Not now" stands only in the steps after the account is made** (area, passkey). It goes on with the post, as does the cross there.
- **Two new lines under the question on a work's page** (`entry.note`, `entry.map`): the old one says that a moderator sees everything
  first, which is not so for posts. They are my words: please read them.
- **Changed after the card, by the lead:** the card put the member's name into the page and kept such pages out of the offline copies.
  Now the page only says that its reader is a member, and is kept as any other; card 7's sheet asks for the name when it opens.
  Signing out and deleting the account empty what the phone has kept (`forgetSavedPages`), so `mine` and `liked` may stand in a page.
- **Outside the card's list:** `join-client.ts`: a query the start address refuses (`%2F` in a tracking link) took `do` with it, and a new
  Facebook account never saw its name step. `styleguide/page.tsx`: two real buttons side by side, until a page has two.

## For later cards

- **Card 7:** keep the stand-in's `event.detail < 2`: the second tap of a double tap lands on the new sheet's backdrop. Refresh only when the
  sheet has closed: a refresh under it wipes its mark from the history entry, and closing then leaves that entry behind.
- **Cards 13b and 14, on `/`:** `JoinButton` and `JoinReturn` take `#join=` out of the address before mine reads it: a second Join sheet, and a
  like that is lost. Let them leave an address that carries a `do` alone (`carriesIntent`).
- **Card 14:** after joining, `run` is called by itself: it gives a like and never takes one back. **Card 18:** put `report.<id>` in a part drawn
  with the page, not in a menu drawn when it opens, or nothing goes on. What nobody but the reader may see (a hidden post) carries `data-dm-private`.

## Changed after the review, by the lead

- **The reader stays where they were.** Facebook brings a page back standing at its top: the tapped button is brought into view before
  anything opens (`show`). And a sheet's history entry carries Next's mark `__NA`: without it, after a tap on a link within the page, the
  router took the sheet's address for the page's, and the page jumped to its top when it was drawn again. Do the same in a sheet of yours.
- **The second tap of a double tap** does nothing in the Join sheet in its first half second (`detail`), as in the post sheet.
- **While one action goes on after joining,** a tap on another button of the page opens nothing (two sheets could stand open).
- Facebook gets the address the sheet was given (`returnTo`), not the address bar's: a refresh under the open sheet takes `do` out of that.
- **The page stands still when a sheet closes.** With a place in its address (`/w/…#records`) Chrome went back to that place as the sheet
  closed, by 412 and 526 px in the tests. `ui/sheet-entry.ts` takes the history entry for the Join sheet and the post sheet, and takes the
  `#…` off the page's own address before: it has done its work. Do not use `history.scrollRestoration = 'manual'` for it: that also holds
  for the way back from the post ("See your post"), which then ended at the page's top.
- **On the map a tap belongs to the place or work that is open there** (`pageOf`), for cards 13b and 14.
- Known and left, each one more tap for the reader: the page's refresh after joining fails (Next then loads the page anew: signed in, at
  its top, the tap forgotten); the page loaded again between the account and the sheet's end (one Back that does nothing).

## Not run, and doubtful

- No production build, no whole e2e suite. Only Chromium and the stand-in Facebook: no iPhone, no Facebook app that opens another browser.
- A like, a comment and a report have no button yet: their way through is tested by unit tests alone.

**Reviewer, first:** `arrivalOf`, then `arrive` and `clean` in `member-action.tsx`, then "an address that this tab did not make" in the spec.
