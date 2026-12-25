# Card 11 — The old forms close, the helpers stay open

Read [00-build](00-build.md) first. Size M. After card 10, in the same session. Beside cards 15 and 16; stands
on cards 6 and 10.

**Goal.** With posts on, the old photo, report and open-report forms take nothing new, and no screen offers a
file or the gallery. What needs no account stays as it is.

**Checks:** C9, C66, C67, C68.

**Read:** PLAN §2 m and §6 "Card 11"; SPEC C9, C66 to C68, §7 (the rows of `docs/SPEC.md` this card changes);
the handoffs of cards 6 and 10; `src/app/api/contrib/route.ts`; `src/app/api/media/route.ts`;
`src/app/contribute/[recordId]`; `ContributeForms.tsx`; `PhotoPicker.tsx`; `PinPicker.tsx`; `FindIt.tsx`; the
pages of open reports and their answers (grep `open`).

**Touch:** the two routes; `ContributeForms.tsx`; `FindIt.tsx` ("I know where this is"); the open-report and
answer screens; `contrib` and `capture` words; `docs/SPEC.md` (the three rows PLAN §6 names, in the words of
SPEC §7); new `e2e/net3-old-forms.spec.ts`, `e2e/net3-no-gallery.spec.ts`; `e2e/net3-layout.spec.ts`.

**What to make,** all of it only while posts are on
- `POST /api/contrib` answers 403 `closed` for `photos`, `report`, `open` and `answer`, and `POST /api/media`
  403 `closed`. `pin` and `confirm` go on as today, with no account, waiting.
- The contribute page has "Place" and "Site check" only. An old address of its photo or report tab leads to
  a line that says photos and words are now posts, with the way to post.
- "I know where this is" leads to "Place", which takes the pin with no photo (SPEC C67).
- What was approved before stays shown (C65), and open reports stay readable without a form.

**Mind**
- **Search for what still says otherwise.** Every line, on every screen, that says photos or reports can be
  sent without an account, that a photo may come from the gallery, or that a report waits for a moderator.
  Give the lines new keys while posts are on; the old words stay as they are for "off".
- A page left open from before the switch still has the old form: its send gets `closed`, and the form
  says so in words.
- `net3-no-gallery` opens every screen with a camera or a photo step and looks for `input[type=file]`,
  hidden ones too. List the screens in the handoff.
- The moderator's queue still shows what was waiting before.
- Leave alone: "Report a mistake or reply", following, the pages of the record.

**Tests first:** those of the PLAN block, and: the old tab addresses; a form left open; a device that is blocked
still cannot send a pin.

**Done means:** your specs pass with `E2E_NET3=1` in both languages at 360×740; the contribution specs of today
pass unchanged (posts off); `net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c10-camera-first` · worktree `.claude/worktrees/net3-c10` · port 3260 · handoff
`docs/handoff/111-net3-c11-old-forms.md`.
