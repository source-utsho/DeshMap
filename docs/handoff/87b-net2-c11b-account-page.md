# 87b — Network step 2, card C11 part b: the ways to sign in on /me

Card `docs/specs/network-2-sign-up/cards/11-account-page.md`, part b. Branch
`net2-c11b-account-page`, cut from `net2-step` (474cf60). Checks: B17, B18, B29 (B34 is part c).
No migration, no new dependency.

## Review points from part a (handoff 87), done first, tests first

1. **A blocked account's passkey.** `removePasskey(…, { allowBlocked })` in `src/lib/auth/accounts.ts`
   answers `blocked` for a blocked account (after `not_found`, so another account's passkey still
   says nothing). `DELETE /api/auth/passkeys/<id>` passes `allowBlocked: !netSignup()`: 403 `blocked`
   only while the sign-up switch is on; with it off the route is as before.
2. **A limit per account** on adding and removing ways: `LIMITS.wayAccount` (bucket `way:acct`, 20
   an hour), one bucket shared by `POST /api/auth/way/add` and `DELETE /api/auth/way/<id>`, taken
   after the 401 check (the per-address limit stays in front of it).
3. **Parallel adds** (`src/lib/auth/last-way.int.test.ts`, "adding at the same moment"): six adds at
   once to an account one short of `MAX_WAYS` give one `ok` and five `too_many`; two accounts adding
   the same address give one `ok` and one `way_taken`, one row; one account adding the same number
   twice gives `ok` and `already_added`. Each repeated four to six times.
4. **Words.** `contrib.me.passkey.last` now says "your only way to sign in; add another before
   removing it" (bn and en), and `docs/SPEC.md` §8 says the last way in (passkey, email, number or
   Facebook) cannot be removed, instead of "the last passkey".

## What was built

- `src/components/join/WaysPanel.tsx` (client): one list of the account's ways (email and number
  masked, `dir=ltr`, Bangla digits for a number in bn; Facebook "connected") then the passkeys, with
  their dates. Remove asks once in the row (no `confirm()`) with a sentence that says the way stops
  signing in and the kept detail is deleted. With one way left there is no remove button and one
  line says why; a blocked account sees its ways, no buttons, and one line. "Add an email" and "Add a
  mobile number" (only the ways `waysSetUp()` names); a full account (`MAX_WAYS`) gets one line with
  the number instead.
- `src/components/join/WayAdd.tsx` (its own chunk, preloaded on pointer-down): the join sheet's
  `AddressStep` and `CodeStep` in the page, `POST /api/auth/code/send` then `POST /api/auth/way/add`.
  Every answer before the code is right is about the code (B10); after it, an address of another
  account says "An account already uses this. Sign in with it instead." (SPEC §5). A way closed for
  the day offers the other one.
- `src/components/join/ways-client.ts` (+ test): `canRemove`, `canAddContact`, `maskedFor`,
  `addLineFor`, `meBackOf` (the `#join=` fragment on /me).
- `src/components/contrib/AccountPanel.tsx`: a `ways` prop; with it the passkey list is WaysPanel's
  (the add-passkey button goes in as children, AccountPanel keeps the ceremony); without it the old
  block is untouched. Rename now names `name_reserved` and `blocked`.
- `src/app/me/page.tsx`: with `netSignup()` and an account, `waysOf()` (masked column only is passed
  on), `waysSetUp()`, `MAX_WAYS`, `blocked`. Switch off: the page is as before.
- `src/components/join/CodeStep.tsx`: one optional prop `button` (the main button's words; "Add" on
  /me). Nothing else in the join files.
- Words: `contrib.me.ways*`, `contrib.me.way.*`, `contrib.me.error.name_reserved|blocked` (bn, en).
  Each way is two lines (its kind, then the shortened value): "Email · e•••@example.com" broke the
  address in the middle at 360 px.
- `e2e/net2-account.spec.ts` (E2E_NET2=1), new tests in `e2e/net2-ways-request.spec.ts`.

## Marked places for later cards

- **Add Facebook** (`WaysPanel.tsx`, comment "Seam for the \"Add Facebook\""; C10b merged into net2-step
  after this card started, the brief kept the drop-in for the next card): drop in
  `<FacebookButton purpose="add" returnTo="/me" label={t('contrib.me.way.add.facebook')}
  onLine={setLine} onSignedOut={() => setLine({ key: 'contrib.me.way.signedOut' })} className="w-full" />`,
  shown when `setUp.includes('facebook') && roomForMore && !ways.some((w) => w.way === 'facebook')`,
  with a new key `contrib.me.way.add.facebook` and the `join` words on /me (its start lines are
  `join.*` keys). The return
  `/me#join=<outcome>` is already read: done → toast; taken, too_many, no, refused, limited → a line;
  anything else → "did not finish, try again". The callback's add path also answers `refused` and
  `limited`, so both have words.
- **C11 part c** (`src/app/me/page.tsx`, after the account section): the area row with "Keep my
  area" and the position row, each its own `<section>` with an h2 like the account's.
- **C12b** (`src/app/me/page.tsx`, the foot, after the settings): the "অ্যাকাউন্ট মুছুন / Delete
  account" section.

## Checks, and how known

All after `git merge origin/net2-step` (cc2d45c: C7 and C15a; no conflicts). A second merge (4f7c766:
C10b) also had no conflicts; typecheck, lint, the unit tests and the two net2 e2e specs were run again.

- `pnpm typecheck`, `pnpm lint`: clean.
- `pnpm vitest run src/components/join src/lib/i18n src/lib/contrib`: 230 passed (17 files), with
  `src/components/join/ways-client.test.ts` (9).
- `pnpm vitest run --config vitest.int.config.ts src/lib/auth/last-way.int.test.ts`: 14 passed (the
  blocked-passkey test failed before the change; parallel tests repeat inside).
- `E2E_NET2=1 E2E_PORT=3243 … e2e/net2-account.spec.ts e2e/net2-ways-request.spec.ts`, phone and
  desktop: 60 passed (account 16 tests × 2, request 14 × 2 with the 3 new review-point tests).
- Switch off, `E2E_PORT=3243 … e2e/net2-off.spec.ts e2e/auth-passkey.spec.ts`: 17 passed, 1 skipped
  (the existing skip); /me with the switch off renders the old passkey block untouched.
- Screenshots at 360×740, bn and en, of every new state (15 each) looked at; fixed the wrapping above.
- Production build, first-load JS (gzip, script tags of the page): `/` 169.3 KB before and after
  (unchanged); `/me` 163.4 KB before, 166.1 KB after (+2.7 KB: WaysPanel and ways-client; WayAdd
  with the join words is its own chunk, fetched on the tap, which the spec checks).

## Done differently, and why

- The limit per account is one bucket for add and remove (20 an hour): a member churning ways one
  way or the other is the same thing to stop; the part-a review asked for "a limit", not two.
- `removePasskey` takes an option instead of reading the switch: `src/lib/auth/accounts.ts` stays
  free of settings and the int test can show both behaviours.
- The Facebook "done" toast is neutral ("connected to your account"): the callback answers `done`
  also when that Facebook was already this account's.
- WayAdd reuses the join steps and words (loaded in its chunk) rather than copying them; the only
  join-file change is CodeStep's `button` prop.
- The card file's branch, port and handoff number (C11, 3246, 87) were the orchestrator's brief's
  instead (c11b, 3243, 87b).

## Try first

- On a phone at 360 px, bn: add an email, type a wrong code, then the right one; remove it again.
- An account with only a passkey (made before step 2): no remove button, the line, add a number.
- `/me#join=taken` and a blocked account.
