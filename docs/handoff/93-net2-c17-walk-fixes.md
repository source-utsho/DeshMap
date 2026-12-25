# net2 C17: fixes from the walk

Card: `docs/specs/network-2-sign-up/cards/17-walk-fixes.md` (the ruling; the walker's notes were
read for detail only). Branch `net2-c17-walk-fixes` (from `net2-step`, merged with
`origin/net2-step` before the last push, no conflicts). No migration. No new dependency.

## Majors

1. **Toast goes away by itself: built.** Root cause: the shared `Toast` kept its timer in a ref
   and cleared it in an unmount cleanup; React's development double mount ran that cleanup right
   after a toast shown at mount (`/me#join=done`), so the timer was gone and the toast lay over
   the heading for the whole visit (reproduced by the new e2e before the fix). The timer now
   lives in an effect keyed on the toast, so every shown toast has a live timer and a dismiss
   button as before. A `duration` option was already in the API; sign-up's toasts pass
   `SAID = { duration: 6000 }` (`join-client.ts`): JoinSheet, WaysPanel, JoinReturn and the
   passkey-added toast on `/me` (only with the switch on). Placement unchanged.
2. **Join banner goes when the sheet closes: built.** `JoinSheet.onClose(signedIn)` says whether
   the sheet closed signed in; `JoinButton` takes `onJoined`, called on such a close. FeedPane
   hides its banner in local state at once; `/following` uses a new client `JoinBanner` that does
   the same. The server refresh still runs; the banner is already gone, so nothing jumps.
3. **Name button "এগিয়ে যান" / "Continue": built.**
4. **Code button "নিশ্চিত করুন" / "Confirm": built.**
5. **Promise: built**, the card's words in bn and en, every variant the same pattern ("only to let
   you sign in again"). SPEC §5's "Sheet, the promise" row changed in the same commit and marked
   "orchestrator's wording, owner-changeable". A unit test says the promise never mentions
   reaching you.
6. **One word list: built** in the sheet, `/me` (switch on), the console card (Facebook in Latin
   letters, m17) and the sign-up parts of Privacy and Terms (ইমেইল, ঢোকার কোড, ঢোকা / বের হওয়া,
   সবশেষ). Base Privacy sentences shown only while sign-up is on are swapped (the existing swap
   mechanism) so the page reads with one list; with sign-up off Privacy and Terms are byte-for-byte
   as before. দেশম্যাপ stays on Privacy and Terms. The only "সাইন ইন" left in Bangla Privacy is
   the moderators' console cookie (not sign-up; a test pins it). DESIGN's Words now say one list.
7. **"আমার পাতা" / "My page": built** in every sign-up line that named the account page.
8. **Calm area step: built.** Order under the switch: the switch, what it came to (status, lines,
   problem) directly under it, SPEC §5's lead line (always visible, the switch's description),
   then a real `<details>` "আরও জানুন" / "More" folding the follow and battery lines (rewritten in
   short sentences). The two "Where I am now" lines (what is sent; only the latest kept, delete on
   My page) stay above the switch, visible before any tap: none of the four position facts is
   folded.
9. **Line after "Where I am now": built**, the card's words, `where-i-am-stored`, under the placed
   area in the sheet; on `/me` a variant without "on My page" (see decisions).
10. **Passkey label: built.** None: "পাসকি যোগ করুন" / "Add a passkey" with a first-passkey hint;
    one or more: "আরেকটি পাসকি যোগ করুন" / "Add another passkey".
11. **Facebook return with no flow: built as a page** (handoff 86's reason: a redirect into the map
    would loop silently in an in-app browser). The callback now answers 303 to
    `/auth/facebook/retry`, a DeshMap page in PageFrame (site header, footer, language switch),
    in the visitor's language: title, body, an in-app-browser line, and a full-width "Try again"
    link to `/?pane=stories#join=retry`. It is 404 unless the switch is on and Facebook is set up;
    noindex, no referrer. Status is now 200 (was 400). The callback change is one function.
12. **Returning line: built**, under the ways line, naming only the ways set up (seven keys).

## Minors

Built: m2 (ঠিক, except "সঠিক অবস্থান" for the exact position as §5 says it; `position.too_coarse`),
m3 ("এখন নয়" / "Not now"), m4 (Facebook lines right under the Facebook button), m5 (the countdown
reads as text, not a dimmed button), m6 ("নম্বর বদলান" / "ইমেইল বদলান"), m7 (signed-out and
delete lines say "বেরিয়ে গেছেন"), m10 (spam-folder hint after an email code, no preview), m11
(remove confirm: the way named for screen readers only, a 44 px outlined red button), m12 (one
focus ring on fields, red when wrong), m13 (`/me` variants of the kept and stored lines), m14
(while a search is typed the label is "আপনার এলাকা খুঁজুন", not "অথবা অন্য এলাকা খুঁজুন"), m17 (console: Facebook), m18 (the passkey sign-in
button says "If you made a passkey before" under its label).
Not built, by the card: m1, m8, m9, m15, m16.

## Decisions

- Toast: the fix is in the shared component (a few bytes); only sign-up passes 6000 ms.
- Switch-off safety: every string also seen with the switch off kept its words; the switch-on screen
  takes a new key (`me.signedInNote.ways`, `me.signOut.ways`, `me.passkey.add.first`,
  `me.passkey.addHint.first/.ways`, `me.passkey.removeConfirm.ways`, Privacy swaps).
- m13 / item 9 on `/me`: `position.whereNow.kept.me` and `position.stored.me` say "below, under “Your stored position”"
  instead of "on My page" (you are on it). These are variants of a §5 position line: **the orchestrator should
  confirm them**; §5's rows themselves are untouched and the hard-rule sentence is untouched.
- Privacy test "keeps the part as it was" now allows the one Bangla word changed with sign-up on
  (ঠিক → সঠিক অবস্থান).
- Returning line en: "Joined before? Use the same … to sign in." (my wording). Passkey
  `addHint.first`: my wording.
- Retry page: no copy-link button (not asked).
- `area.follows` stays visible (it says what choosing does, not how the switch works).

## Tests

- First, failing, then passing: `e2e/net2-walk-fixes.spec.ts` (toast gone within 9 s and stays
  gone; `/following` banner gone within 1.5 s of the sheet closing, with server answers delayed 6 s;
  `/me` words and the passkey label before and after a passkey). `net2-position.spec.ts`: the
  disclosure (closed, opens and closes by keyboard, the §5 lines visible while closed), the line
  after "Where I am now" in the sheet and on `/me`, m14's label. `net2-facebook*.spec.ts`: the 303,
  the page (200, noindex, nothing of Facebook's answer), its button opens the ways with the line.
  `join-client.test.ts`: the promise and the returning line per set of ways.
- Results (after merging `origin/net2-step` at ad870dd): typecheck and lint clean; `pnpm test`
  152 files, 1749 passed; `net2-off` 12 passed (unchanged spec). Whole net2 e2e: 301 passed, 30
  failed, 46 skipped. Of the 30: C17's own (area-passkey "Skip" after a sign-out, the Privacy
  word in console-legal, the position search line) were fixed and pass on rerun; the
  ERR_NETWORK_CHANGED ones pass on one rerun. **11 per project still fail and are not C17's**
  (specs and routes this branch does not touch; they fail on `net2-step` as it stands):
  `net2-ways-request` ×7 (its `plantCode` hashes `mark:code`, C16 now binds the sender,
  `mark:transport:code`, so 422), `net2-here` :120 (GET now answers 200, the spec expects 405),
  `net2-delete-request` :107 (refused mark reason `blocked`, the spec expects the block reason),
  `net2-codes` :187 (the ways answer now has `joining`).
- JS (one production build): `/` 169.5 KB of 170 (unchanged). `/me` signed out 171.1 KB (the
  placeholder 168 fails, constant left as told), `/me` member 171.1 KB (within 175).

## Stale request specs brought up to date

A second builder, after the walk fixes. Each of the 11 failures was the spec, not the server: the
server had changed on purpose in a later card, and the spec now states the new truth (no assertion
dropped; the new behaviour asserted).

- `net2-ways-request` ×7: the code hash binds the sender (C16, `codeHash(mark, code, keys,
  transport)`). New helper `e2eCodeHash` and `E2E_TRANSPORT` (`email: file`, `mobile: screen`, as
  playwright.config.ts NET2_ENV) in `src/lib/auth/testing/e2e.ts`; `plantCode` uses it. No other
  spec plants codes.
- `net2-here` (C15c): `GET /api/auth/here` is 401 signed out, 200 `{on:false}` with "keep" off
  (exactly that body, `no-store`), `{on:true}` after it is turned on, `{on:false}` after off, and
  `{on:false}` for a blocked member even with the flag on.
- `net2-delete-request` (C12b): `refused_mark.reason` is `blocked`, and the moderator's words (made
  unique per run) are in no column of the refused mark.
- `net2-codes` (C15d): the ways answer has exactly `joining, signedIn, stopped, ways`; `joining`
  false before a code, true after a right code for a new address, false once the account is made.
- `readOutbox` skips a message file it cannot parse and looks again: the file sender creates the
  file and then writes it, so a reader beside another test's send could read it empty (seen once:
  `Unexpected end of JSON input`).
- `net2-me-budget`: `ME_SIGNED_OUT_KB = 173`, `ME_MEMBER_KB = 175` (orchestrator's numbers).

Whole suite (`E2E_NET2=1`, port 3241), 25 December 2026: 339 passed, 3 failed, 46 skipped. The
three (desktop): `net2-area-passkey` :256 (the outbox read above), `net2-facebook` :202 and
`net2-position` :327 (the map's tiles answered "Failed to fetch" under load, map state `error`).
`--last-failed`: 3 passed. `net2-off` alone: 12 passed. Typecheck and lint clean.

## Screens

Every changed state at 360×740 in bn and en, named after the walk's files, in the session's scratch
folder `net2/c17/shots/` (85 files), looked at one by one.

## Tokens

About 2.5 M tokens in the session (many file reads, two compactions, the full e2e runs).
