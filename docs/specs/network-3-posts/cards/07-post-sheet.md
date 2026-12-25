# Card 7 — The post sheet, words only

Read [00-build](00-build.md) first. Size M. Beside cards 5b and 12; stands on cards 2, 5a and 6.

**Goal.** "Post" on a page opens a sheet. The member writes, taps "Post", and everybody can read it.

**Checks:** C4, C5, C6.

**Read:** PLAN §2 q and §6 "Card 7"; SPEC C3 to C8 and §5 (every line of the post sheet, "After posting");
the handoffs of cards 2, 5a and 6; in `src/components/join/JoinSheet.tsx` the sheet's frame only (its history
entry, Escape, the focus, the heading); `JoinSheetLazy.tsx` for what shows when the code does not come.

**Touch:** `PostSheetLazy.tsx` (the real one), new `PostSheet.tsx`, `PostButton.tsx`, `PostsSection.tsx` and the
four page files (only to put "Post" in the section's slot); `GET` in `src/app/api/auth/account/route.ts`;
`compose` words under your marker; new `e2e/net3-post-sheet.spec.ts`; your sheet in `e2e/net3-layout.spec.ts`.

**What to make.** The sheet for a page that is given: which page it is for; the words box with its count;
under it, before anything is typed, the lines of §5 (everybody sees it, under this name; no private
person's details) and the link to the rules; "Post". A slot for photos (card 9). Sent: the line "Posted. It is
live for everyone now.", a way to the post, and "Close"; behind the sheet the page shows the new post first.

**Mind**
- **Nothing typed is blocked, changed or cut.** Past 500 letters the count says by how many, and "Post"
  waits. Letters are counted with `letterCount`, as the server does.
- **Nothing typed is lost.** Closing the sheet by mistake keeps the words while the page stays open.
- **The same words, the same key.** Every try with unchanged words sends the same `key`, so a second try
  after a lost answer posts once. Changed words get a new key. Once an answer has come the key is dropped, and
  nothing is sent again without a tap: a key is free again when its post is deleted, so a late second try
  would bring the post back.
- **Each answer has its line, and the words stay:** no network or a server error ("Try again"); signed out in
  the meantime (a way to sign in and come back to the same words); blocked; a limit, with the time from
  which the member can post again, in Dhaka time; a page that is gone.
- The answer also carries `state`. Only `public` is said to be live: a hold (card 29) adds its own line.
- With a phone's keyboard open at 360×740 the words and "Post" are both in reach.
- One history entry; X, Escape, the backdrop and Back close the sheet and stay on the page. Keep card 6's
  `event.detail < 2`: the second tap of a double tap on "Post" lands on the new sheet's backdrop.
- **The page is drawn again only when the sheet has closed**: a refresh under an open sheet wipes its mark
  from the history entry, and closing then leaves that entry behind.
- **The page tells the button that the reader is a member, not their name** (00-build, 16). The sheet asks for it:
  `GET /api/auth/account` → `{ displayName }`, 401 `signed_out`, not there while posts are off; fetched with the
  sheet's code on pointer-down. "Post" waits until the name has been shown, for the member has to know it (C5).
  So whoever has been signed out meanwhile learns it before writing, not after.
- `/post-rules` is card 30's: the link leads nowhere until then. Say so in the handoff.
- The sheet is code of its own, fetched on pointer-down. Nothing of it is in a page's first JavaScript.

**Tests first:** those of the PLAN block (the entry on a work's page is card 6's), in a second browser without
an account for "everybody", and: each answer above; 500 and 501 letters with Bangla conjuncts; closed by
mistake and opened again; a double tap; a visitor who joins and finds the sheet open; the words `<b>` and a web
address shown as typed on the page.

**Done means:** your spec passes with `E2E_NET3=1` in both languages at 360×740, and so do cards 5a's and 6's;
`net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass; look at your own screenshots of the sheet
(empty, too long, failed, sent) and say in the handoff what you saw.

**Yours:** branch `net3-c7-post-sheet` · worktree `.claude/worktrees/net3-c7` · port 3257 · handoff
`docs/handoff/107-net3-c7-post-sheet.md`.
