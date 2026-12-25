# Card 9a — The member's own blur

Read [00-build](00-build.md) first. Size M. The same session then builds card 9b. Beside cards 13 and 14; stands
on cards 5a, 8a and 8.

**Goal.** A member marks any part of their own photo, and it is blurred: on the phone before the photo is
sent, and on the server afterwards.

**Checks:** C17.

**Read:** PLAN §2 g and §6 "Card 9"; SPEC C17 and ruling 12; the handoffs of cards 5a, 8a and 8;
`src/lib/posts/blur-cells.ts`; `src/components/camera/shutter.ts` (a picture on a canvas).

**Touch:** new `src/components/posts/BlurEditor.tsx`, its lazy wrapper, `blur-canvas.ts` with a test;
`PostMenu.tsx` ("Blur part of a photo", for the author); `compose` words under your marker; new
`e2e/net3-blur-own.spec.ts`; your screen in `e2e/net3-layout.spec.ts`. Not `PostSheet.tsx`: card 9b puts the
editor there, with the props below.

**What to make**
- `BlurEditor({ picture, onDone, onClose, mode })`: the photo, filling the sheet; a finger's drag marks a part,
  a tap on a mark takes it away, "Undo" takes the last. Several marks. `mode: 'phone'` answers a new picture
  in which the parts are blurred; `mode: 'server'` answers the marks as fractions of the photo.
- `blur-canvas.ts`: the blur on plain pixel data (so that it is tested without a browser): `markBox` and
  `drawCells` of `blur-cells.ts`, which the server uses too, then each box softened within itself. Marks are
  applied one after the other on the same pixels: read from the clear picture, a small mark inside a large
  one would bring detail back. The new picture is a fresh JPEG with nothing else in it.
- In the menu of one's own post with photos: choose the photo, mark, see it, "Blur these parts". A line says
  before the tap that the clear picture is then destroyed.

**Mind**
- **What the member sees is what is sent.** The editor shows the blurred parts as they will be, before "Done".
- In `phone` mode the clear picture never leaves the phone, and is dropped from memory once replaced.
- `POST /api/posts/photo/<id>/blur` takes `{ spots }`, 1 to 50 (`MAX_MARKS`), and answers `{ id, v }`: the
  photo's address changes with its picture. The page must show the new picture without a reload, in the list
  and on the post's address.
- A mark can be made without a drag: a button adds one in the middle, arrow keys move it, plus and minus
  change its size. Each mark has a name a screen reader can say, and "Remove".
- Scrolling and pinching the page must not start while a finger marks a part; the page stays still.
- No network or a refusal: one line, the marks stay, "Try again".
- Marks are kept inside the photo, and a mark smaller than a finger is made as large as one. The editor draws
  the box that `markBox` gives (null: no part of the photo), so that nobody sees a smaller one than will be
  blurred. Its edges lie on the photo's grid, a fiftieth of the longer side: they move in small steps.
- A mark that the server gets back as it was drawn takes the same squares (`markBox` of its own box).

**Tests first:** those of the PLAN block about the blur, with card 8a's rule for how coarse it is, and: two
marks, one taken away; a mark at the edge; the keyboard's way; the uploaded bytes are blurred already
(`page.route`, with card 9b's sheet if it is merged, else the editor's own answer); the served photo after a
blur; another member has no such menu.

**Done means:** `blur-canvas.test.ts` passes; your spec passes with `E2E_NET3=1` in both languages at 360×740,
and so does card 5a's; `net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass; look at a
screenshot of a blurred face-sized part and of a large one, and say in the handoff what can still be seen.

**Yours:** branch `net3-c9-blur-camera` · worktree `.claude/worktrees/net3-c9` · port 3266 · handoff
`docs/handoff/109a-net3-c9a-blur-editor.md`.
