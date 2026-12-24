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

## Not done, left for later

- **Alpha SMS reason words (seam).** Reasons (`low_balance`, `not_authorised`, …) live only on
  `AlphaSendResult` and in a journal line (handoff 81, decision 2); nothing stores them. So
  `senderTroubles()` in `counts.ts` returns `[]`, with a comment; the notice, the words
  (`signup.trouble`) and the type `SenderTrouble` are ready. A later card should count reasons by day
  (a table or a column) or have the console call `alphaBalance()`.
- **Reserved names (B13)** are not stated in Terms: the rule was not in the code when written; add one
  line when it is.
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
