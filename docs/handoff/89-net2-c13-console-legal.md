# 89 — Network step 2, card C13: console counts, Privacy and Terms

Card `docs/specs/network-2-sign-up/cards/13-console-legal.md`. Branch `net2-c13-console-legal`, cut
from `net2-step` and merged with `origin/net2-step` twice (C5, C8a, C11a, then the code/join/ways
routes). Checks: B23, B24. No migration.

## What was built

- `src/lib/legal/facts.ts` (own section at the bottom): `CODE_FACTS`, `SENDING_SERVICES`,
  `LOCAL_TRANSPORTS`, `sendingServices(way)`, `ON_DELETE` (deleted / withdrawn / stays). Tied to the
  code by `src/lib/legal/facts.test.ts` (`code.ts` digits, life and tries; `SENDERS`; `delete.ts`
  table by table and the migrations; `facebook.ts` scope and `debug_token`).
- `src/app/privacy/content.ts`: with sign-up on, `withSignup` swaps three sentences that are no
  longer true (it throws if an old sentence is gone), adds lines to "kept" and "others", and adds the
  parts `account`, `codes`, `facebook` and `delete-account` (the last made from `ON_DELETE`, in its
  order). With sign-up off the page is exactly as before. C8a's position paragraph is kept intact.
- `src/app/terms/content.ts`: an `account` part after "sending" with sign-up on: your own number,
  email, Facebook or passkey; a code is for you alone and DeshMap never asks for one by phone; no
  pretending to be someone else; a moderator may block and the block holds after deletion; delete
  yourself (link to `/privacy#delete-account`).
- `src/lib/auth/counts.ts`: `signupCounts({db, now, env})` (accounts by `made_by`, today in Dhaka and
  in all; `app.send_count` by way and transport; each way's daily stop from `stoppedWays`/`dailyMax`;
  which ways use the `screen` sender) and `signupNotices()` (preview first, then stopped, then sender
  trouble).
- `src/components/admin/SignupCounts.tsx` on `/admin`, only when `netSignup()`: notices, accounts
  table, codes per way against its stop, codes per sender. Numbers only, through `formatCount`.
- `src/components/admin/QueueItemCard.tsx`: the C12a deleted-author note (bn and en).
- i18n: `admin.signup.*` and `admin.item.deletedNote` in `bn/admin.ts` and `en/admin.ts`.
- `e2e/net2-console-legal.spec.ts` (E2E_NET2=1).

## Checks, and how known

- `pnpm vitest run src/lib/i18n src/lib/legal src/app/privacy src/lib/auth/counts.test.ts
  src/components/admin`: 91 passed, 1 skipped (the Facebook facts test: `facebook.ts` is C10a and not
  in net2-step yet; it is `skipIf` the file is absent and runs by itself once C10a merges).
- `pnpm vitest run --config vitest.int.config.ts src/lib/auth/counts.int.test.ts`: 4 passed (three
  runs in a row; own letters-only transport words, made-up days from 2011 on because Asia/Dhaka had
  summer time in 2009, cleans only its own rows).
- `E2E_NET2=1 E2E_PORT=3248 pnpm test:e2e e2e/net2-console-legal.spec.ts`: 8 passed (phone and
  desktop, bn and en), before and after the last merge. It counts under its own sender word per
  worker (3 today, 8 in all, exact), asserts the texts preview notice, email accounts today >= 1, no
  `@`, no 11-digit run and no coordinate in the card, none of the member's detail, mark, locked bytes
  or masked form on the page, no sideways scroll at 360 px; `/privacy#delete-account`, `#account`,
  `#codes`, `#facebook`, `#position`; `/terms#account`. After the run no `zzcon…` row is left.
- Switch off: `E2E_PORT=3248 pnpm test:e2e e2e/legal-pages.spec.ts e2e/admin-backup.spec.ts
  e2e/net2-off.spec.ts`: 31 passed, 1 skipped (as before), unchanged.
- `pnpm typecheck`, `pnpm lint`: exit 0 after the last merge.
- Tests seen failing first: the content tests (8 failed) and counts (module missing). The facts tests
  passed at once because the facts were written from the code before the tests; said honestly.

## Fix round after review (25 Dec)

- **M1** `facts.ts`: `deliveryOf(transport)`, `setupFrom`, `signupSetup(env)` (from `waysSetUp` and
  `transportOf`). `privacyContent(lang, signup, setup = signupSetup())`: `#codes` and `#others` name
  only the sender really set per way; `screen` says "in this preview no code is sent … shown on the
  screen", `file` says "on this test server … written to a file", no sender says the way is not
  offered. The account opener lists only the ways set up. First code line says DeshMap *makes* a code.
- **M2** Facebook facts test un-skipped and rewritten: scope is exactly `public_profile`; Graph calls
  are only `oauth/access_token` and `debug_token`; `facebookIdentity` returns the id and no token; no
  token column; the callback seals the app-scoped id once and hands it to `addWay`/`setJoinProof`
  (mark + locked, masked null). Words now say exactly that; the untrue "removing DeshMap in Facebook
  stops signing in" is gone. `#facebook` (and its line in `#others`) shows only when `waysSetUp()`
  has facebook; `#delete-account` does not depend on it.
- **M3** `notice` on both content objects, rendered by `LegalDoc` under the lead
  (`data-testid="legal-notice"`), only with sign-up on. Extra files: `LegalDoc.tsx`,
  `src/app/{privacy,terms}/page.tsx` (one prop each); needed to put a sentence near the top.
  Sign-up off: pinned by sha256 of each page's content (privacy: the parts and the cookie rows listed
  when off) as on main before C13.
- **M4** Position line names both buttons from **`contrib.position.whereNow`** ("আমি এখন যেখানে আছি" /
  "Where I am now") and **`contrib.position.keepHere`** ("আমি যেখানে যাই, এলাকা সেখানেই থাকুক" / "Keep my
  area where I am"), labels from SPEC §5. **C8 part b and C9 part b screens must use these keys**, so
  the page and the buttons stay the same words. Deleted when Keep-my-area is turned off, when the
  member deletes it, and with the account; a second line says a visitor not signed in is untouched.
- **m1** "What stays:" / "যা থেকে যায়:" between the two delete lists.
- **m2** Bangla fixes as listed; one spelling ই-মেইল in all new text (and C2's join cookie row, shown
  only with sign-up on); ঘুলিয়ে ফেলা replaced in new text only (older lines keep it: off page unchanged).
- **m3** No reliable signal tells a deleted account's items from never-signed-in ones (C12a moves them
  to a fresh identity with `account_id` null), so the note left `QueueItemCard.tsx` (file back to as
  before C13) and is one line on the sign-up card: `admin.signup.deletedNote` (two sentences, "আটকে
  দেওয়া" as in Terms).
- **m4** Terms line tied to `checkPublicName`: DeshMap, moderator, admin. **Difference:** the review
  mentioned offices/"official"; the code does not reserve them (test proves "Upazila Office" and
  "Official" pass), so the line does not claim it.
- **m6** `#account`: the shortened form is seen only by the member on /me and kept as it is, not
  locked; Facebook has none.
- **m7** e2e writes no `app.send_count` and asserts no total; numbers stay in `counts.int.test.ts`,
  the card's rendering in `src/components/admin/SignupCounts.test.ts` (made-up counts through a pure
  `SignupCountsView`). Live `zzcon%` rows listed read-only: 0, so nothing deleted.

## Not done, left for later

- **Alpha SMS reason words (seam).** Reasons (`low_balance`, `not_authorised`, …) live only on
  `AlphaSendResult` and in a journal line (handoff 81, decision 2); nothing stores them. So
  `senderTroubles()` in `counts.ts` returns `[]`, with a comment; the notice, the words
  (`signup.trouble`) and the type `SenderTrouble` are ready. A later card should count reasons by day
  (a table or a column) or have the console call `alphaBalance()`.
- The deletion steps name the button **অ্যাকাউন্ট মুছুন / Delete account** on [My page](/me). That
  button is C12b's; it must use this label (or the privacy words change with it).

## Decisions

- The plan names `src/lib/privacy`; the pages' words live in `src/app/privacy/content.ts` and
  `src/app/terms/content.ts`, so I added there. `page.tsx` files are untouched: the content functions
  take `signup = netSignup()` as a default.
- Extra file `QueueItemCard.tsx`: the card asks for the C12a note on the console. It shows only on a
  published item with no display name and with sign-up on, so the switch-off console is unchanged.
- No compliance claim, nothing marked final: a lawyer reviews before the site goes public.
- Position paragraph: C8a's, kept as it is (both test blocks kept in the merge).

## What the reviewer should try first

1. `/admin` with sign-up on and the `screen` sender: the preview line comes first and names texts;
   search the card's HTML for `@` or a number; set `DESHMAP_SMS_DAILY_MAX=0` to see the stopped line.
2. `/privacy#delete-account` in bn and en: does it read as Facebook's deletion instructions on its
   own? Then `/privacy` with sign-up off: no new part.
