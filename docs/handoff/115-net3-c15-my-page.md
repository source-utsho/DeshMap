# net3 card 15: "My page" lists what a member posted and was told; a way to it on every screen

Card `docs/specs/network-3-posts/cards/15-my-page.md`, branch `net3-c15-my-page` from `net3-step`. Behind `postsLive()`. No migration, no new
dependency. Two new addresses: `GET /api/posts/mine?cursor`, `POST /api/posts/notices { seen: [ids] }`.

## Names the next cards use

| Name | One line |
|---|---|
| `addNotice(tx, { accountId, kind, postId, commentId?, rule?, note? })` `src/lib/posts/notices.ts` | cards 19, 21, 25, 29: tells a member, inside the act's own transaction; `accountId: null` (has left) tells nobody |
| `unseenCount`, `markSeen(accountId, ids)`, `myPage()` same file | `myPage()` is `{ news }` for a member; null, and no query, for a visitor |
| `ownPosts(accountId, { cursor?, only? })` `read.ts`; `ownItemList`, `myPosts` `items.ts` | a member's own posts and comments in every state, each with its notices |
| `RULE_KEYS`, `isRuleKey` `src/lib/posts/rule-keys.ts` | card 17's file, made now: `removed_rule` and `rule` hold these six keys, `posts.rule.<key>` their words |
| `<MyPageLink t news words?>` | the link; no hook in it, so it is server HTML on the map |
| `<OwnState>`, `<Told>` `OwnParts.tsx`; `Item` in `MyPosts.tsx` | the state and the notices in words; card 27's message box goes into `Item`, under `Told` |
| `<OlderPosts ask>`, `Listed<T>` `list.ts`; `seedNotice` `testing.ts` | "Older" for any list; a notice for a test |

## Checks and what proves them

- **C27** `net3-my-page` (8 tests, bn and en, 360×740): every state, a gone record, a removed one with its rule; the mark on the map, three sheets,
  two pages and the feed, gone after "My page" showed it, also by Back and in another tab; a plain fetch, a prefetch and a tab nobody looks at do not
  clear it; a lost write leaves it; a visitor has no link; nothing yet; 21 posts; a new notice of an old post stands first, whole.
- `notices.int`, `read.int` (5 new), `notices.test` (no query for a visitor), `OwnParts.test` (every state, rule and kind in both languages).
- **C69** `net3-layout`: 7 screens, bn and en. **C70** `net3-off`, unchanged. Both addresses are in `net3-requests`.
- 14 mistakes made on purpose, one at a time: each fails a test.
- **C71** first-load JavaScript on a production build, posts on and off, visitor and member alike: `/` **169.56 KB** of 170, `/me` **172.4 KB** (limits 173, 175).
  `net3-my-page` and `net3-layout` pass against that build too.

## Decided here, not in the plan

- **One's own list has no end.** C73 keeps others from collecting posts; here a member must find what to delete (C7).
- **What is new stands first**, under "New for you", whole, however old the post; it stays there while the page is open. A notice whose post is gone, or
  about a report they made, stands there too, and later under the list (the newest 20).
- Of a removed post or comment neither the words nor the photos leave the server: its page, time, rule and notices do, with the moderator's note.
- A comment under a post that is closed says that nobody sees it, and does not name the page.
- Seen: by ids, once the page is in front of somebody. On leaving, the router is asked to refresh, so Back shows no old mark.
- `report_decided` without a `rule` reads "kept", with one "removed": card 25 or 21 must write it so.
- Posts stand first on `/me`, with a link down to the account. With posts on, pins and site checks are "Sent for the map" (they go on),
  everything else "Sent before posts"; each only when there is any.
- At 360 px the bar holds all four because "Back to the map" loses its words, whole, where there is no room (`BackToMapLink tight`); its name for
  a screen reader stays. In a place's sheet the link stands at the end of the money line: the row of buttons is full. For members alone that line is 8 px higher.
- The empty list's way to the feed loads the page anew: the panes read the address before a soft navigation has changed it.
- `/me` loads the list as code of its own (`MyPostsLazy.tsx`): imported directly it cost everybody 19 KB (190.3), signed out and with posts off too.
- `/me` was never among the pages a phone keeps (`UNSAVED_PAGES`, `public/sw.js`): nothing to change.

## Not done, or in doubt

- "You can write to the moderator once" is said with `removal_asked`; the box is card 27's. No card writes a notice yet: only tests do.
- Card 13b changes the head of the feed too. Merged: tabs, "Post", then this link. Look at 360 px in both languages.
- A post in "New for you" keeps the old name on its card when its author changes the name on the same page, until the page is read again.
- More than 100 unseen notices: the first visit marks 100.
- **The map's first load is 0.23 KB bigger with that split** (169.33 before it), 0.44 KB are left: none of this card's code is in it, the bundler
  cuts the shared code another way.
- `net3-layout` "a like that was refused" (card 14) fails now and then on a production build, 2 of 14: it taps the heart before the page's code runs.
- Not run: the whole e2e suite.

**Reviewer, first:** `/me` as a member with a hidden post (`seedNotice`), then Back; and `/?place=U-166` at 360 px in Bangla.
