# 82 — net2 C6: the join sheet

Branch `net2-c6-join-sheet`, cut from `net2-step` (9008a02), merged with `origin/net2-step` at 1b5f7dc.
Checks covered: B1, B2, B3, B4, B6, B13, B14, B25, B27, B33, plus the three points from the review of C3.

## What was built

**Component tree** (everything below `JoinButton` is in one lazy chunk):

```
JoinButton (src/components/join/JoinButton.tsx)          join-button   aria-haspopup=dialog
└─ JoinSheetLazy (next/dynamic + partOr, ssr:false)        fetched on pointer-down, shown on tap
   └─ JoinSheet (<dialog>, own I18nProvider: join bn+en)   join-sheet [data-step]  · join-panel
      ├─ header: join-back (address, code) · h2 join-title (aria-live, focused on open) · join-close
      ├─ WaysStep    join-ways · join-way-mobile · join-way-email [data-stopped] · join-stopped
      │              · join-passkey · join-promise
      ├─ AddressStep join-address [data-way] · join-address-input · join-send · join-other-way
      ├─ CodeStep    join-code · join-code-sent · join-preview · join-code-input · join-check
      │              · join-note · join-resend · join-change
      ├─ NameStep    join-name · join-name-input · join-finish | join-start-again
      └─ ErrorLine   join-error (role=alert; present only while it has text)
```

`parts.tsx` holds `Field` (label, 48 px input, hint, error, aria-describedby/aria-invalid) and `ErrorLine`.
`join-client.ts` holds the pure helpers with unit tests: `codeFrom` (Bangla → Latin digits, at most 6),
`looksLikeMobile` / `looksLikeEmail` (the light check before sending; the server still decides),
`whereOf`, `roundedWait`, `backOf`, `lineFor` (every problem → a key of the join words) and `post`.

**Entry points** (all return to the same screen signed in, through `router.refresh()`):
- Feed: `feed-join` line above the feed in `FeedPane` (words `now.join.lead`, `now.join.button`).
- Following: `following-join` card on `/following` (`join.entry.following`, `join.entry.button`).
- Account page: `AccountPanel` gets an optional `join` prop; when given and nobody is signed in,
  `account-signed-out` shows the lead and the Join button instead of the passkey form (passkey sign-in
  is in the sheet). With the switch off nothing changes (net2-off.spec.ts passes, 12).

**States and their words** (keys under `join.`):

| State | Words |
|---|---|
| Ways, loading | two skeleton rows; `title`, `under`, `promise` (SPEC §5) |
| Ways | `way.mobile`, `way.email`, `or`, `passkey` |
| A way not set up | the button is absent; none set up: `way.none` |
| A way stopped today | button shut with `way.stopped` under its label; `way.stopped.line {way}`; all stopped: `way.stopped.all` |
| Address | `mobile.title/label/hint`, `email.title/label/hint`, `send.button`; bad shape: `mobile.invalid`, `email.invalid` |
| Send answers | `send.limited {time}`, `send.failed` + `send.try.other {way}`, `send.stopped {way}`, `rate.limited {time}`, `code.wait {n}`, `refused` |
| Code | `code.title`, `code.sent {where}` (SPEC), `code.preview {code}` (SPEC; the code is drawn large), `code.label`, `code.button`, `code.resend`, `code.resend.wait {n}`, `code.resent`, `code.change` |
| Code answers | `code.wrong {n}`, `code.wrong.last`, `code.gone`, `code.invalid`, `refused` |
| Name (new account only) | `name.title`, `name.label`, `name.helper` (SPEC), `name.button`; `name.empty/short/long/reserved`; `name.no.proof` + `start.again` |
| Passkey | `passkey.cancelled`, `passkey.unknown` |
| Done (toast) | `done.joined {name}`, `done.signed.in` |
| Any step | `offline`, `network`, `try.again` |

Wait times are rounded up the way people say them (`roundedWait`: under a minute in seconds, then
minutes, then hours), in the language's digits. The same words answer a new address and an address
that has an account until the code is right (B10).

**Behaviour.** Native `<dialog>` with `showModal`; focus goes to the heading on open and back to the
button on close; Escape is claimed (Panes would otherwise read it as "back to the map"); the sheet
pushes its own history entry, so the phone's back button closes it (the SearchOverlay pattern). The
bottom sheet follows `visualViewport` (`--join-kb`, `--join-vh`), so the keyboard never covers the
field or the main button. Number field `type=tel inputmode=tel autocomplete=tel`; email field
`type=email inputmode=email`; code field `inputmode=numeric autocomplete=one-time-code`, six digits
sign in at once, Bangla digits accepted. On Chrome for Android, WebOTP (`navigator.credentials.get({otp})`)
fills the code from the text, cancelled when the step ends. A wrong code clears the field and keeps
the focus there. "Send a new code" counts down the server's minute.

**From the review of C3** (`src/app/page.tsx`, own lines): `signup.join` is `!account && signupLive()`;
a blocked account is treated as signed out (no `start` from its area, no Join button; C9a's `here`
flag now also uses the unblocked member). e2e: a blocked member with an area opens the whole country;
an area gone from `pub.place` (`U-99999`) opens the whole country and throws nothing.

## The two seams

- **C10b (Facebook):** `WaysStep.tsx`, the comment `Seam for card C10b` under the code ways: draw
  "Continue with Facebook" third when `state.ways` has `'facebook'`. The `#join=` return is already read:
  `JoinButton` opens the sheet with the fragment and removes it; `backOf()` parses
  `name | done | no | retry | taken`. The sheet handles `done` (toast, refresh) and `name` (name step);
  `no`, `retry` and `taken` open the ways step and are C10b's to word.
- **C7 (area step):** `JoinSheet.tsx`, `finishName`, the comment `Seam for card C7`: a new account goes
  on to the area step there (B6, B15) before `finish()`.

## Checks (all pass)

- `pnpm vitest run src/components/join src/lib/i18n`: 66 passed (16 of them the join helpers).
- `pnpm typecheck`, `pnpm lint`: clean.
- `E2E_NET2=1 E2E_PORT=3241 pnpm test:e2e e2e/net2-join.spec.ts`: 14 passed on phone, 14 on desktop,
  after the merge. It joins by email (outbox) from the feed and by number (preview line, Bangla digits,
  WebOTP stand-in) from Following, in bn and en; signs a member in from /me with no name asked;
  checks the chunk is fetched only after the tap, Escape and back closing with the focus returned, a
  way not set up absent, a stopped way and the address's `stopped` answer (both answered in the browser
  by `page.route`, no live day row touched), the reserved name refused, buttons ≥44 px and no sideways
  scroll, and every answer's line. Network addresses 203.0.113.180–199; rows cleaned by `cleanSignup`.
  One cold-start run on the phone timed out waiting for hydration on the first test (dev compile on slow
  4G); it passed on every other run.
- `E2E_PORT=3241 pnpm test:e2e e2e/net2-off.spec.ts`: 12 passed.
- **First-load JS of `/`** (one prod build, `next start`, map-budget's method): **switch off 169.3 KB,
  switch on 169.3 KB** of 170 KB (handoff 79: 169.2). The Join button lives in the lazy feed chunk and the
  sheet in its own; the Risk 5 fallback was not needed.

**Screenshots** (scratch folder `…/scratchpad/net2/c6/shots/`, not committed; `JOIN_SHOTS=<dir>` writes
them again): `{phone,desktop}-{bn,en}-` + `1-ways`, `2-ways-stopped`, `3-mobile-invalid`,
`4-email-stopped`, `5-mobile`, `6-send-limited`, `7-send-failed`, `8-rate-limited`, `9-all-stopped`,
`10-code-preview`, `11-code-wrong`, `12-code-gone`, `13-refused`, `14-name`, `15-name-short`,
`16-no-proof`, `17-offline`, `18-email`, `19-email-invalid`, `20-code-email`, `21-name-reserved`
(84 files). After looking at them: "Closed today" moved under the way's label (beside it, the English
label wrapped at 360 px), and the preview code is drawn large and spaced.

## Done differently from the plan, and why

- `now.join.lead` / `now.join.button` added to the `now` words (outside the Touch list): the feed is a
  client chunk with no server strings, and the `join` namespace is not a client namespace (it travels
  with the sheet's chunk, B27).
- The sheet has its own small `post()` helper instead of a shared fetch wrapper: it keeps the whole
  problem body (`triesLeft`, `open`, `retryAfter` from the header) and says offline/network plainly.
- `/me`: with the switch on, the Join button replaces the passkey form for a signed-out visitor; passkey
  sign-in is the sheet's last option, so nothing is lost.
- Test numbers follow the repo's `01700000000`.

## Reviewer: try first

1. `JoinSheet.tsx`: the history entry and close path (Escape, back button, backdrop, done → toast after
   the popstate), and the `visualViewport` sizing on a real phone keyboard.
2. `lineFor` in `join-client.ts`: every server problem in handoff 80's contract has a line.
3. `page.tsx` merge: both C9a's `here` and the blocked-member rule are kept.
4. The gate note from C3, not this card: on a prod build `/` for a signed-in member must answer
   `Cache-Control: private, no-store`.

Tokens: about 210k.
