# Card 5b — The post's own address

Read [00-build](00-build.md) first. Size S. Beside cards 7 and 12; stands on card 5a.

**Goal.** Every post has an address, `/p/<id>`, that shows all of it, and "Share" gives that address.

**Checks:** C23, C28.

**Read:** PLAN §2 a, r and §6 "Card 5"; SPEC C23, C28, C30, C36 and §5 (the strip's second line, the hidden
and the removed line); the handoffs of cards 4 and 5a; `src/components/share/ShareButton.tsx`, `links.ts`,
`metadata.ts`; how `src/app/me/page.tsx` keeps itself out of search engines.

**Touch:** new `src/app/p/[postId]/page.tsx`; `ShareButton.tsx` and `links.ts` (an explicit `path`);
`PostMenu.tsx` ("Share" uses it) and `PostCard.tsx` (the links to the address); `posts` words under your
marker; new `e2e/net3-post-page.spec.ts`; your page in `e2e/net3-layout.spec.ts`, in `ofThePlace` of
`e2e/net3-photo-place.spec.ts` (card 8: no page holds a photo's exact spot), and in the lists of
`e2e/net3-off.spec.ts` only if card 1 left it out (say so).

**What to make**
- The post in full, its photos at full width, the strip, under it the line "This is what the record says.
  …", a way to its page, and a place for the comments (card 14; until then the count).
- One line and nothing else for a post hidden from everybody, and for a removed one. A post that waits, or
  is not there, answers "not found". Its author still reads a waiting or a hidden post here, with a line
  that says which it is.
- For a record that is gone: the title the post kept, and that it is no longer in the data (C30).

**Mind**
- `getPost(id, viewer)` of card 4 answers with the view, `'hidden'`, `'removed'`, or null (there is none, or it
  waits for a moderator, which only its author is told). `postItems` of card 5a adds the strip.
- `robots: { index: false, follow: false }`.
- The share card and its title are the page's own (`shareMetadata`), never the member's words: a preview in
  a chat app cannot be hidden again.
- For a hidden, removed or missing post the metadata says nothing of it: no name, no words, no page.
- An id is 22 random characters. Anything else is "not found" before the database is asked.
- "Share" for a work leads to `/p/<id>`, not to the work: `shareUrl` rebuilds a work's address today.

**Tests first:** those of the PLAN block about `/p/<id>`, and: each state seen by a visitor and by the author;
the metadata of each; a malformed id; "Share" from a list and from the address itself.

**Done means:** your spec passes with `E2E_NET3=1` in both languages at 360×740, and so do card 5a's;
`net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c5b-post-address` · worktree `.claude/worktrees/net3-c5b` · port 3265 · handoff
`docs/handoff/105b-net3-c5b-post-address.md`.
