# net3 card 9a: the member's own blur

Card `docs/specs/network-3-posts/cards/09a-blur-editor.md`, branch `net3-c9-blur-camera` from `net3-step`. In the menu of a post of one's
own with photos stands "Blur part of a photo": choose the photo, mark parts with a finger, see them blurred, "Blur these parts". The same
editor blurs a photo on the phone before it is sent; its place is the post sheet (card 9b). No route, no migration, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `<BlurEditorLazy mode picture title onDone onClose>` `components/posts/BlurEditorLazy.tsx` | the sheet, over whatever is open, with a history entry of its own. `mode: 'phone'`: `picture` a Blob, `onDone(blurred)` gets a new JPEG; `sent`: a first try had sent the clear one. `mode: 'server'`: `picture` an address, `onDone(marks)` answers null (done) or a `BlurProblem`. Since card 9b its frame is `PhotoDialog.tsx` and its waiting for code `LazyPart.tsx` (see 109b) |
| `preloadBlurEditor()` same file | its code, when a finger comes down |
| `usePictures(post)`, `picturesNow(post)`, `blurPhoto(photo, marks, lang)` `components/posts/blur-photo.ts` | the pictures a post has now, after a blur in this tab. `LivePost` asks it, so a screen that draws with `LivePost` needs nothing more; one that draws `PostCard` alone shows the old picture until it is drawn again |
| `blurPixels`, `boxed`, `markBetween`, `FINGER` `components/posts/blur-canvas.ts` | the blur on plain pixels, and where a mark goes. **Card 21:** the marking of "Ask for a blur" can stand on these; its limit of a quarter of the shorter side is not in them |

## Checks and what proves them

- **C17, afterwards:** `net3-blur-own` "a member marks parts…" (the served photo is blurred at both sizes, the clear picture's files are gone,
  one request for a double tap), "at the post's own address, and Back" (the list, the kept list and the address show the new picture without a
  reload, also after a second blur), "without a finger", "what goes wrong" (seven lines, the marks stay), "an answer that was lost", "closing",
  "what does not come", "nobody else has it". `blur-photo.test.ts` (9).
- **C17, how coarse:** `blur-canvas.test.ts` (16): under a sixteenth of the detail; the same is left of two photos whose squares have the same
  average; a small mark in a large one; the edge; a mark is the box that `markBox` gives, and read again it takes the same squares.
- **C17, before sending** is card 9b's: `net3-photo`.
- C69: three screens in `net3-layout`. C70: `net3-off`, unchanged.
- 12 mistakes made on purpose in the pixels, the marks and the request: 11 failed a test; for the 12th (a mark not widened to its box) one is
  stricter now. Three more on the screen each failed a test of `net3-blur-own`.
- Card 5b's `net3-post-page` knows the new row in the menu of a post that waits or is hidden: its author can blur there too.

## Decided here, not in the plan

- **A `<dialog>` like the Join and the post sheet, not `ui/Sheet`:** that one is the map's and follows the finger, which marks here.
- **No callback for the new `v`.** The tab remembers which picture took the place of which, and every `LivePost` looks there. The old address
  serves the new picture too, but the browser would go on showing the clear one it has for it.
- A tap on the free photo marks a part as large as a finger: the way for a hand that does not draw and has no keys.
- While a photo is being blurred X, Escape and the backdrop wait. The phone's Back closes the sheet; the page then says what became of it.
- After "no answer came" and "no longer there" the page is asked for again when the sheet closes.
- "Blur these parts" cannot be pressed without a mark. In both modes there are at most 50 marks at a time.
- 404 has one line for its two reasons: the photo is gone, or another member is signed in here by now.

## What can still be seen (360 px, drawn faces, a photo of 1600 px)

- With 12 cells, as first built: of a face of 120 px a smear in the colours of skin, hair and shirt; of a face in a mark of exactly 12 squares its
  glasses, beard and hairline. **Now 3 to 5 cells** (below): blots of skin, hair and shirt, whatever the size of the mark.
- A mark over the eyes alone leaves all that lies beside it clear.
- What sticks out of a mark stays readable: the editor shows that before the tap.

## Not done, or in doubt

- Chrome drops a tap that follows within 0.4 s on a drag that ends at full speed (it takes the drag for a flick). A second tap works.
- Preview and stored photo have the same cells; the edges between them are softened by two slightly different means.
- Not run: a production build, the whole e2e suite.

- The map's sheet of a work or a place (card 16) draws `PostCard` without scripts. On Back to one that was open before the blur, the member's own
  browser can still show the clear picture that it has, until the page is read anew. Nobody else gets it: the server has only the blurred one.

**Reviewer, first:** `BlurEditor.tsx` `finish` and the unmount effect (Back while the server works), then `PhotoDialog.tsx` `closed`.

## Changed after the review, by the lead

- **Coarser** (`MAX_CELLS = 5` in `blur-cells.ts`, for the phone and the server): every mark ends in 3 to 5 cells along its longer side. In 12, a mark that
  covered a face exactly left glasses, beard and hairline to see; in 6 the hair and the tone of the skin; in 4 to 5 only blots.
- **A third mode, `sent`** (`BlurEditorLazy`): the photo stands in the sheet, but a try had sent it, and the post may be public though no answer came. The
  editor then blurs at the server first and closes only when that is done; no connection, a limit or "signed out" are said in it, and the marks stay.
  Its line says that the clear picture went to DeshMap and is destroyed there too. `unheard` is the line where an upload got no answer.
- **The editor goes with its photo** (`leave`): when the photo is dropped under it (another member came in), it takes its own step in the history back,
  so the phone's Back still closes one thing.
- A blur asked for under another member's name is refused (`another`): see 109b.
