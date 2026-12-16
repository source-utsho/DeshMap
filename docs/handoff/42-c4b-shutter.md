# Round 2, card 4b: the camera's shutter opens the capture flow (branch `c4b-shutter`)

Brief: `~/records/deshmap-round2/cards/c4b-shutter-capture.md`. Owner's go-ahead 16 Dec 2026.

## What was built

- **The shutter takes a photo.** `src/components/camera/shutter.ts`:
  - `grabFrame(video)` draws the frame showing now on a canvas and makes a JPEG (quality 0.9) at the
    video's own size, capped by `frameSize()` at 2048 px on the long side;
  - `shotFix(fix)` hands the flow the position only when it is good (accuracy ≤ `GPS_LIST_M`, 50 m),
    in the flow's own shape `{ lng, lat, accuracy }`; a rough or missing one gives `null`.
- **Then the capture flow opens over the camera** (`CameraPane.tsx`, `takePhoto`), all loaded on the
  tap, in parallel:
  - `import('@/components/capture/CaptureFlow')`;
  - the `contrib` and `capture` words of the language being read (`flowWords`).
    `ClientMessages` is a server component, so it cannot be used inside the camera pane (a client
    island); the pane wraps the flow in `I18nProvider` with those words instead, the way it already
    does for `camera`. The map route sends `capture` but not `contrib`;
  - with a good fix, `nearWorks([lng, lat])` from `src/components/capture/near.ts` (the 3×3 block of
    z12 tiles, tile numbers only). If it fails the flow gets `near = null` and fetches it itself.

  The flow is a dialog (`data-testid="camera-capture"`, `role="dialog"`, labelled "ছবি পাঠান" /
  "Send a photo") at `z-40` over the pane, given a new `key` per shot. Its back button (`onClose`)
  goes back to the live camera and focuses the shutter again.
- **The work named by the shutter is chosen first.** New optional prop `prefer` on `CaptureFlow` (see
  Deviations).
- **The shutter is usable whenever the video plays** (`phase === 'on'`); before that it is disabled.
  - It is now always a `<button>`. Its name is "{headline}-এর ছবি দিন" when a work is within
    `SHUTTER_M`, else "ছবি তুলুন" / "Take a photo".
  - `camera.shutter.rough` / `.none` are now hints: `aria-describedby` (an `sr-only` span) and
    `title`. They are reworded to say the work is chosen after the photo.
  - `data-record-id` carries the named work, for tests.
- **While the flow is open:**
  - the video is paused, and an `onPlay` guard pauses it again if the stream restarts under the flow;
  - the card frame loop (rAF) stops;
  - the GPS watch and the compass listener stop. The sensors effect now runs on
    `sensing = running && !capturing`.

  On close all of them resume. Leaving the pane or hiding the page stops everything as before. The
  camera stream itself stays open while the flow is open.
- **The object URL.** The pane makes none. The still is a `Blob`; CaptureFlow makes its preview URL
  and revokes it on unmount, which is what closing does.
- **Privacy.** Nothing leaves the phone before "পাঠান": no POST, no coordinate in any address, only z12
  tile numbers (`/api/tiles/cards`, `/api/near`). The pane's header comment ("What leaves the phone")
  and the strings `camera.start.private` / `camera.help.private` (bn, en) now say that a photo from
  the shutter is sent only on "পাঠান".
- **New strings** (bn, en): `camera.shutter.take`, `camera.capture.title`.

## Files

- `src/components/camera/CameraPane.tsx`: shutter, flow dialog, pause/stop/resume, header comment.
- `src/components/camera/shutter.ts` and `shutter.test.ts`: new.
- `src/components/capture/CaptureFlow.tsx`: the `prefer` prop (3 lines) and the header's call example.
- `src/lib/i18n/messages/{bn,en}/camera.ts`.
- `e2e/camera.spec.ts`:
  - the rough-position test now expects an enabled shutter with the hint;
  - two new tests: the shutter on a good fix, and on a rough one.

## Tests run

- `pnpm vitest run src/components/camera src/lib/i18n`: 76 passed (camera 32, including 6 new;
  i18n 44).
- `pnpm typecheck`: clean. `eslint` on `src/components/camera`, `src/components/capture` and
  `src/lib/i18n/messages`: clean.
- `E2E_PORT=3252 pnpm test:e2e e2e/camera.spec.ts e2e/capture.spec.ts`: 16 passed, 18 skipped (the desktop
  project skips the phone-only camera tests). Two earlier runs each had one unrelated flake, and each
  of those tests passed in the other runs: a Fast Refresh while the handoff was being written, and
  `ERR_NETWORK_CHANGED` in `capture.spec` "Pin it here".
  - The new shutter test checks:
    - the still is the video's own size;
    - the chosen work is the shutter's work;
    - while the flow is open the video is paused and `{tracks 1, watches 0, listeners 0}`;
    - before send there is no POST, no coordinate in a URL, and `/api/near` only for z12 tiles in the
      3×3 block;
    - Back gives a playing video, `{1, 1, 1}`, the shutter focused, and the camera asked once.
  - The rough-position test checks that the flow opens with the photo and search, with no chosen
    work, no candidates and no `/api/near` request.

## Deviations from the brief

- **`prefer` prop on `CaptureFlow`** (a change in `src/components/capture/`, allowed "if truly
  needed").
  - The first e2e run showed the flow choosing a different work from the one the shutter named:
    - near the test point, the shutter named `C-2723491` (135 m);
    - the flow chose `P-1951862`, a planned record with the same site, which is in `/api/near` but not
      in the camera's tiles. `candidatesNear` ties them and keeps array order.
  - Without the prop, "the work within `SHUTTER_M` is chosen first" cannot be guaranteed. Fetching
    `/api/capture/work?id=` for the named work was rejected: a work id near the phone is a position.
  - `prefer` only picks among the flow's own candidates; with no fix it is not passed.
- **`ClientMessages` not used** (server component). Done instead as described above.
- **GPS stops too** while the flow is open, not only the compass: one sensors effect owns both, and
  the flow has the fix it needs.

## Open items

- **docs/DESIGN.md "Camera view"**, "Controls" in the as-built note (the line starting "The
  **shutter** (until X4) opens today's photo form"), is now out of date. Docs were out of this card's
  bounds. Suggested text: "The shutter takes a still of the video and opens the capture flow over
  the camera; with no work within 300 m, or a rough position, it says so as a hint and the flow starts
  with search."
- **If the pane is left while the flow is open,** the flow stays open and is still there on return.
  The camera and sensors stop as before.
- **No visible hint text,** only the `title` and the screen-reader description. A visible line would
  need room in the bottom row; DESIGN decides.
- **No screenshot** of the flow over the camera was taken. The existing camera screenshot tests did
  not change.

## Fix round (16 Dec)

- **"every work in reach" e2e (failed 3 of 3).** Not caused by this card's code: the same probe run
  against main's `CameraPane.tsx` behaves the same. The test's second loop called `isVisible()` straight
  after `face()`, before the frame loop had drawn the new heading. The cards follow a low-pass of the
  heading (~180 ms), so the reading was the count for the heading before. The loop stopped at heading
  60 (no "more here" there) because 30 had shown one, then waited for a button that never showed. Now
  the test records the headings where the count was seen and goes back to each one. It waits until the
  count holds still over 12 frames, clicks only where it is shown, and otherwise fails naming those
  headings. 3 of 3 pass.
- **Send bar.** The flow dialog's `pb-6` left 24 px of the flow showing below the sticky "পাঠান" bar.
  The padding is removed, and the shutter e2e now checks that the bar sits on the dialog's bottom edge
  (with the old padding it fails: 24 px).
- **DESIGN "Camera view"**, as-built "Controls": the shutter now takes a still and opens the capture
  flow (the handoff's suggested text, plus what stops while the flow is open).
