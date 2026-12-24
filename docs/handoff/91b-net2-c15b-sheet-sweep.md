# 91b — Network step 2, card C15 part b: the join sheet sweep

Card `docs/specs/network-2-sign-up/cards/15-minor-sweep.md`, items 8–18 (items 19–24, the area
step, and part c, the Facebook button, are other builders'). Branch `net2-c15b-sheet-sweep`, from
`net2-step`, merged with `origin/net2-step` before the last push. No migration. No exported name
changed (names added only). Fakes only: no call reached Alpha SMS.

## Per item

8. **`fits()` waits for the rise.** Before measuring, it awaits `finished` of every finite animation
   in the sheet (`getAnimations({ subtree: true })`, endless ones such as the shimmer left out). No
   tolerance on 44 px. `fits()` takes the dialog's test id, so the chunk-failed sheet (item 15) is
   measured the same way. Stability: `net2-join.spec.ts --repeat-each=3`, both projects: 114 of 114 passed.
9. **Lines for the passkey answers.** `lineFor`: only `refused` gets `join.refused`; `forbidden` and
   `not_own_page` fall to `join.try.again`. What the server answers (read in
   `src/app/api/auth/login/verify/route.ts`): 400 `unknown_passkey` (no such passkey), 400 `expired`
   (no challenge), 400 `not_verified`. A closed prompt is the browser's `NotAllowedError` (or
   `AbortError`). New `passkeyProblem(error)` and `passkeyLine(problem)`: `cancelled` → no line,
   `unknown_passkey` → `join.passkey.unknown`, the rest as `lineFor`. The words
   `join.passkey.cancelled` are now unused and removed (bn and en). Tests: a unit test per answer;
   an e2e against the real server with Chrome's virtual authenticator on `localhost`: no passkey
   on the phone (Chrome ends the prompt with `NotAllowedError`) says nothing and stays on the ways;
   a passkey for `localhost` that DeshMap never made gets a real 400 `unknown_passkey` and its line.
10. **`#join=done` while signed out.** Already done by C10b: `readWays` closes with "signed in" only
    when `GET /api/auth/ways` answers `signedIn`. The test existed (`net2-facebook.spec.ts`, "every
    other way back"); it now also checks the sheet stays on the ways step and that "You are signed
    in" is nowhere on the screen.
11. **The preview code after "wait".** The sheet keeps, in a `useRef` map (memory only, gone when the
    sheet closes), the code the preview sender showed per address (`addressKey`: a number as
    01XXXXXXXXX however typed, an email trimmed and in small letters), for the code's 10 minutes. A
    `wait` answer to a first send goes to the code step with that code. Pure helpers `addressKey`,
    `keepShown`, `shownFor` with unit tests; e2e: in "by number from Following", back and send again
    inside the minute: the wait line and the same code.
12. **Empty lines stay laid out.** `ErrorLine` and the code step's note use `empty:absolute` instead
    of `empty:hidden`: out of the flow (no gap added), but not `display: none`, so the live region is
    watched. e2e `linesLaidOut()`: every `role=alert|status` in the sheet, empty ones included, is
    not `display: none`.
13. **WebOTP.** The running wait's `AbortController` is kept in a ref; a digit typed by hand aborts
    it; a wrong code bumps a `round` state that is in the effect's dependencies, so a new wait
    starts (a new code already started one through `waitUntil`). A credential that arrives after
    its wait was stopped is ignored. e2e (en; the logic has no words): a stand-in counts the running
    waits: 1 → typed digit 0 → wrong code 1 → typed digit 0 → `page.clock` past the minute, "Send a
    new code" → 1.
14. **Words.** `send.limited`, `name.no.proof`, `refused` exactly as the card gives them (en
    `refused`: "This number or email cannot be used on DeshMap."). The preview code goes through
    `toDigits` (e2e: `৪৮২৯১৩` in bn). `under` and `promise` per set of ways really set up:
    `waysWords(ways)` picks among the spec's pair (all three), C10b's `.no.facebook` pair (number
    and email) and five new pairs (`under.mobile.facebook`, `.email.facebook`, `.mobile`, `.email`,
    `.facebook`, the same for `promise`). Facebook alone promises only "to let you sign in again":
    DeshMap has no way to write to such a person. While the ways are being asked, the number-and-
    email pair shows, as before; with no way at all, neither line shows. Unit test: every subset, both
    languages, names no way that is not set up; e2e: email only.
15. **The chunk does not come.** `JoinSheetLazy` no longer uses the shared `partOr` stand-in (which
    toasts and closes). Its own loader tries twice (`again`), then gives a small dialog
    (`join-failed`): the common words "This could not be opened…", "Try again" and "Close". Each
    showing first tries once more; "Try again" loads and then shows the sheet itself; Close and
    Escape give the focus back to the button. It must live outside the chunk it stands in for, so it
    is in the first load: see the number below. e2e (bn and en, service workers blocked): every
    `/_next/static/**.js` is fetched through the route and the one that holds the sheet's own test
    id is aborted, so the real file is found by what it is, in dev and in a production build alike.
    In the production build the sheet's code was three files (Turbopack gave each of its three
    lazy hosts, feed, `/following` and `/me`, a copy), for example `3hgzw7shl_mt4.js`; the test
    aborts whichever one is asked. It passed on that build in bn and en, phone and desktop.
16. **Not-known count.** Already in the page's digits (the translator writes numbers through
    `formatNumber`, which `formatCount` calls). Now passed as `formatCount`'s string; a count of 1
    is passed as the number 1 so the English one/other choice still works. A test pins bn digits
    and en one/many; it passed before the change too (the output is the same), so it guards rather
    than proves a fix.
17. **Negative balance.** `typeof raw === 'number' && raw >= 0`; test: `-5` as a number and as a
    string are `bad_answer`, `0` is a balance.
18. **The documented GET, once.** `alphaBalance` asks by POST first. When the POST is answered
    (an HTTP answer) with neither a balance nor "not authorised", it asks once by
    `GET …/user/balance/?api_key=…`. No answer in time or no connection is not asked again. Both
    asks share one controller and one time limit (2 s from the console). Errors leave `ask()` as a
    reason word only. Tests: the GET happens once after five kinds of POST answer; never after a
    balance, a 405, no connection or a timeout; a 405 on the GET is `not_authorised`; both asks
    within 2 s; no answer and no log line carries the key, `api_key` or the provider's host. Still
    to confirm against the real account when the owner supplies the key.

## The code send's limit per network address

Each by-number join in `net2-join.spec.ts` now sends twice (item 11), and `/api/auth/code/send`
allows 10 an hour per address (`LIMITS.codeIp`). After five full runs inside the hour, the spec's
20 addresses ran out and three joins got 429. `ownNet()` now picks from two ranges of 20
(203.0.113.100–119, the range the brief offered, and 180–199). A single run sends about 16 codes.

## Files outside the card's list

- `e2e/net2-area-passkey.spec.ts` line 281: one line, reads the preview code back from Bangla
  digits (item 14 changed what it reads). Nothing else in that spec touched.

## Numbers

- **First-load JS of `/`** (one production build, `next start`, `e2e/map-budget.spec.ts`):
  **169.4 KB** of 170 KB (the card's 169.36 before, rounded the same way). The chunk-failed
  dialog sits with `JoinSheetLazy` in the lazy feed chunk (and the `/following` and `/me` ones),
  not in the map's first load.

## Tests

- `pnpm typecheck`, `pnpm lint`: clean.
- `pnpm vitest run src/components/join src/components/admin src/lib/auth src/lib/i18n`: 23 files,
  304 tests passed (after the last code merge of `origin/net2-step`; the merge after it brought docs only).
- No integration test was touched.
- `E2E_NET2=1 E2E_PORT=3245 playwright test e2e/net2-join.spec.ts e2e/net2-facebook.spec.ts`:
  66 passed (after the merge, phone and desktop).
- `E2E_PORT=3245 playwright test e2e/net2-off.spec.ts`: 12 passed.
- Seen failing first: the unit tests for items 9, 11, 14 and 17–18 (10 failed in `join-client`, 4 in
  `alphasms`), and the e2e for items 12, 13 and 15 (5 failed on the code before the fix). Item 16's
  test passed before the change too (see above). The passkey e2e (item 9) was written after
  `passkeyLine` was already in the sheet.
- `net2-facebook.spec.ts` "a new person": it failed on `net2-step` as it was (not from this card):
  since C7 a new account goes on to the area step and the passkey offer, and the spec waited for
  the sheet to close after the name. It now passes both by, as `net2-join.spec.ts` does.
- Screenshots (360×740, bn and en) in the session's scratch folder: `phone-*-2a-ways-email-only`,
  `-3b-code-again`, `-10-code-preview`, `-30-chunk-failed`, `-31-passkey-unknown`.

## Tokens

About 0.9 M tokens in all (an estimate: the session was compacted once).
