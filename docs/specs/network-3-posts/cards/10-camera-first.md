# Card 10 — The camera-first flow ends in a post

Read [00-build](00-build.md) first. Size L: the largest card of part 1; keep to it. The same session then builds
card 11. Beside cards 15 and 16; stands on cards 8, 9a, 9b and 13b.

**Goal.** The map's camera, `/capture` and "Help find → Add a photo" all end in a member's post: the photo
first, then "Which work is this photo of?".

**Checks:** C15, C16.

**Read:** PLAN §2 f, m, u and §6 "Card 10"; SPEC C9, C10, C15, C16 and §5 ("Pin it here"); the handoffs of cards
6, 8, 9b and 13b; `CaptureFlow.tsx`: its head comment, then lines 112 to 380 and 560 to 800;
`CameraPane.tsx` 180 to 260, 370 to 400 and 470 to 485; `src/app/capture/page.tsx`; `FindIt.tsx`;
`src/components/capture/near.ts`.

**Touch:** `CameraPane.tsx`, `CaptureFlow.tsx`, `src/app/capture/page.tsx`, `FindIt.tsx` ("Add a photo" only: the
other button is card 11's); what a member's sign-in state needs to reach them; `capture` and `camera` words;
new `e2e/net3-camera-first.spec.ts`; your screens in `e2e/net3-layout.spec.ts`. `e2e/capture.spec.ts` and
`e2e/camera.spec.ts` stay untouched: they run with posts off.

**What to make,** all of it only while posts are on
- After the shutter: "Which work is this photo of?" as today (works near, works that name the road, a search,
  "None of these"), then the post sheet with the photo, its position and time, and the page. "None of these"
  gives `page: { kind: 'here' }`.
- The answer's `pinOffered`: true, "it waits for a check"; false, the post stands and a line says that the pin was
  not taken. A second try after a lost answer has none (card 8): then nothing is said of the pin.
- For a work with no known site: "Pin it here", off by default, with the line of §5, sent with the post. For a
  work with a suggested site near the phone: "Is this the site?", as today; the answer goes as today's
  waiting `confirm` when the post has gone.
- `/capture` and "Help find → Add a photo" open the post camera (card 9b), with the work already chosen in the
  second.

**Mind**
- **A visitor joins before the photo, not after it.** The way to Facebook leaves the page, and a picture in
  memory is gone. The shutter, `/capture` and "Add a photo" open the Join sheet first, and come back to the
  camera.
- `shotFix` drops a position rougher than 50 m. A post needs any position within the setting: hand on the
  position with its own time, and use the 50 m rule only for the pin and the near list.
- With posts on, the camera needs a position before the shutter works (C10, C11); today it does not. The lines
  that say the position stays on the phone go from these screens, and the lines of §5 stand there.
- No file input and no gallery on these screens (C9).
- A member who came from a page's "Post" is not asked which work.
- "Is this the site?" and the post are two things: if the answer fails, the post stands and a line says so.
  Nothing of a post counts for the site by itself (PLAN §2 u).
- With posts off every one of these screens is as it is today: the old path stays in the file until card 11
  and the switch have settled. Keep the two paths apart in the code, not in a condition on every line.

**Tests first:** those of the PLAN block, and: a visitor at the shutter; a rough position (300 m) that still
posts; the work changed after the pin was ticked; the photo kept when the search finds nothing; a post that
fails and is tried again from here.

**Done means:** your spec passes with `E2E_NET3=1` in both languages at 360×740, and so do cards 6's, 7's and
9b's; `camera` and `capture` specs pass unchanged; `net3-off` passes; `pnpm typecheck`, `pnpm lint` and
`pnpm test` pass.

**Yours:** branch `net3-c10-camera-first` · worktree `.claude/worktrees/net3-c10` · port 3260 · handoff
`docs/handoff/110-net3-c10-camera-first.md`.
