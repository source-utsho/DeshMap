# Card 6 — Join before acting

Read [00-build](00-build.md) first. Size S. Beside cards 5a and 8; stands on card 1.

**Goal.** A visitor who taps "Post" gets the Join sheet over the same screen, with one line that says why,
and goes on with what they were doing, signed in. Likes, comments and reports will use the same way.

**Checks:** C1.

**Read:** PLAN §2 n and §6 "Card 6"; SPEC C1, C2 and §5 ("A visitor taps Post"); handoff `101-net3-c1`;
`src/components/join/JoinSheetLazy.tsx`, `JoinButton.tsx`, `JoinReturn.tsx`; in `JoinSheet.tsx` the props (72
to 90), the title and heading (450 to 520); in `join-client.ts` `returnCandidates`; `ContributeEntry.tsx`;
`e2e/net2-join*.spec.ts` for the way a test joins by email and by the stand-in Facebook.

**Touch:** `JoinSheet.tsx` and `JoinSheetLazy.tsx` (a `lead` prop); new `src/lib/posts/intent.ts` with a test;
new `src/components/posts/member-action.ts` and `PostButton.tsx`; a stand-in `PostSheetLazy.tsx` (a sheet
with its title and a way to close; card 7 makes the real one); `ContributeEntry.tsx`; `compose` words under
your marker; new `e2e/net3-join-action.spec.ts`; your screen in `e2e/net3-layout.spec.ts`.

**What to make**
- `intent.ts`: `do=post`, `do=like.<id>`, `do=comment.<id>`, `do=report.<id>`, an id being 22 characters of
  base64url. Anything else is nothing.
- `useMemberAction(member)`: a member's tap runs the action. A visitor's tap puts `do` in the address, keeps
  the same value in this tab (`sessionStorage`) and opens the Join sheet with the lead line; signed in, the
  page is refreshed, both are cleared and the action runs.
- `PostButton`: "পোস্ট করুন" / "Post", told by the server whether the reader is a member.
- On a work's page, with posts on, "Have you seen this work yourself?" offers "Post", "Place" and, as today,
  "Site check"; "Photos" and "Report" go (C2, C67). With posts off it is today's, to the byte. (The plan gave
  this to card 7; it is here so that this card has a button to test.)

**Mind**
- A Facebook sign-in leaves the page and comes back with `#join=…` in the address. A work's page has no
  `JoinButton` to read it, so your part does, in the same way: `done` goes on with the action; any other
  answer opens the sheet with its line.
- **An address never acts for a member.** `do` runs only when this tab holds the same value, put there by
  the tap. Otherwise it is removed and nothing happens: a shared link must not open a sheet, and must
  never give a like. It is read once, on every screen that knows it.
- A page can hold two "Post" buttons (this one and the section's). One tap, or one `do`, opens one sheet.
- "Not now" and every other way to close the Join sheet leave the page as it was, without `do`, with the
  focus on the button.
- The lead line stands in the sheet's first step only.
- Nothing of the Join sheet reaches the page's first JavaScript: it is fetched on pointer-down, as today.

**Tests first:** those of the PLAN block (on a work's page; card 7 adds the place's), and: the way back from
Facebook with "done", with "cancelled" and with a new account; a `do` this tab did not make, signed in and
signed out; "Not now"; two buttons on one page.

**Done means:** your spec passes with `E2E_NET3=1` in both languages at 360×740; step 2's join specs pass
(`E2E_NET2=1`, the files that open the Join sheet); `net3-off` passes; `pnpm typecheck`, `pnpm lint` and
`pnpm test` pass.

**Yours:** branch `net3-c6-join-first` · worktree `.claude/worktrees/net3-c6` · port 3256 · handoff
`docs/handoff/106-net3-c6-join-first.md`.
