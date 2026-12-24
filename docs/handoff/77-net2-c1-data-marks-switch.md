# 77 — Network step 2, card C1: data, marks and locks, switch

Card `docs/specs/network-2-sign-up/cards/01-data-marks-switch.md` (PLAN "C1"). Branch
`net2-c1-data-marks-switch`, cut from `net2-step`. Checks made true: B21 (no detail in clear), B26
(the switch: off is the site as before). Nothing a visitor can reach: no route, page or component.

## What was built

- `db/migrations/161_signup.sql`: the whole step's schema, additive. `app.account` gets `made_by`,
  `area_place_id`, `here_on`, `here_place_id`, `here_set_at`; `app.follow` gets `auto`; new tables
  `app.account_way`, `app.member_position`, `app.login_code`, `app.refused_mark`, `app.send_count`.
  Applied to `deshmap_test` only (by the integration tests' global setup). **Not applied to the live
  database**: the orchestrator applies it before any card's e2e writes to the new tables (C2 on).
- `src/lib/switches.ts`: `netSignup()`.
- `src/lib/auth/contact.ts`: normal forms, masks, the two keys, marks, lock/unlock (pure, node:crypto).
- `src/lib/auth/ways.ts`: the store of ways (server-only).
- `src/lib/contrib/rules.ts`: `checkPublicName`.
- `src/lib/auth/testing/e2e.ts`: helpers for the `net2-*` specs.
- `playwright.config.ts`: `E2E_NET2=1` selects `e2e/net2-*.spec.ts` (not `net2-off`) and starts the
  server with sign-up on, a contact key made at random, email by `file`, texts by `screen`; the
  normal suite ignores `net2-*` except `net2-off` and starts it with `DESHMAP_NET_SIGNUP=off`.
- `e2e/net2-off.spec.ts`: every §4 address is 404 with the switch off; `/me`, `/following`, a place
  and its stories show no join button and no `#join=`.
- `.env.example`: the step's setting names, no values.

## Checks, and how known

- `pnpm vitest run src/lib/auth/contact.test.ts src/lib/switches.test.ts src/lib/contrib/rules.test.ts`:
  56 passed.
- `pnpm test:int` (settings loaded, migration 161 on `deshmap_test`): 35 files, 211 tests passed;
  `src/lib/auth/ways.int.test.ts` is 13 of them.
- `pnpm typecheck`, `pnpm lint`: clean.
- `E2E_PORT=3241 pnpm test:e2e e2e/net2-off.spec.ts`: 12 passed (phone and desktop).
- Selection: `playwright test --list` lists `net2-off` and no other `net2-*`; with `E2E_NET2=1` a
  throw-away `e2e/net2-probe.spec.ts` was the only file listed (then deleted).
- B21: `ways.int.test.ts` "no column holds a detail in clear" searches every text, varchar, char,
  bytea and json column of the six touched tables for the email, its local part, the number in three
  forms, its last eight digits and the Facebook id; positive controls prove the search finds a mask,
  a mark and bytes of a locked value where they are.
- `unlock()` is called only by tests (`grep -rn "unlock(" src` shows contact.ts and the two tests).

## Not done (later cards)

- No sender, code, route, page, sheet or Facebook (C2 on). `removePasskey` still does not count
  ways (C11 changes it to the one "last way" rule; `removeWay` already counts passkeys).
- `readOutbox` assumes C2's `file` sender writes one JSON file per message (`way`, `to`, `subject?`,
  `text`, `at`) into `DESHMAP_OUTBOX_DIR`, names sorting by time. C2 may change both sides together.
- The fake-Facebook settings in `playwright.config.ts` are left for C10.
- PLAN §9's token row for C1 is not filled (PLAN is not in the Touch list).

## Decisions

1. Mark = HMAC-SHA256 over `way:detail` under a mark key; lock = AES-256-GCM under a lock key; both
   keys derived from `DESHMAP_CONTACT_KEY` (64 hex) by HKDF-SHA256 (salt `deshmap-contact`, info
   `mark:v1` / `lock:v1`). Lock layout: version byte, 12-byte nonce, ciphertext, 16-byte tag; AAD
   `deshmap-lock:v1:<kind>` so a locked email cannot be unlocked as a position. At most 291 plain
   bytes (the column's 320).
2. `login_code` holds marks, not locked addresses; `refused_mark` keeps `key_version` (a mark made
   under one key cannot be re-made under another).
3. Extras not in the plan, kept small: `wayUsed` (sets `last_used_at`, the account page shows it),
   `sealDetail` (mark + lock + mask in one call so no caller forgets one), `normaliseFacebookId`,
   `normaliseDetail`.
4. `createAccountByWay`, `addWay`, `removeWay` run in a savepoint when handed a transaction
   (`db.begin` does not exist on one), so C4 can make account, way and session in one transaction.
   Tested.
5. `checkPublicName`: reserved words are matched on a Latin "skeleton" (NFKD, marks off, look-alikes
   folded, repeats collapsed) and a Bangla one (vowel signs off, near letters folded). `deshmap` and
   `moderator` are refused across the whole name; `admin` (added, as a close form of moderator) only
   within one word, because "Muhammad Mintu" skeletons to "...madmin...". Real names in the tests.
6. Test ids `join-button` and `join-sheet` are named here (net2-off looks for their absence); C6
   must use them.
7. Unit tests make mobile numbers at random per run, no fixed number; emails are `@example.com`.
8. A server already on 3241 is reused by Playwright (`reuseExistingServer`) with whatever settings
   it was started with: stop it before switching between the normal and `E2E_NET2=1` runs.

## Exported names

`src/lib/switches.ts`
- `netSignup(env?)` — true only when `DESHMAP_NET_SIGNUP` is exactly `on`.

`src/lib/auth/contact.ts`
- `WAYS`, `Way` — `email`, `mobile`, `facebook`.
- `LockKind` — a way or `position`; part of the lock's AAD.
- `KEY_VERSION` — 1; first byte of every locked value, stored on refused marks.
- `ContactKeys` — `{ version, mark, lock }`.
- `contactKeys(raw?)` — derives the two keys from `DESHMAP_CONTACT_KEY`; throws if missing or weak.
- `normaliseEmail(s)` — trimmed, NFC, lower case, checked; else null.
- `normaliseMobile(s)` — Bangladesh mobile in any usual writing (Bangla digits too) to `+8801XXXXXXXXX`; else null.
- `normaliseFacebookId(s)` — digits only, as given; else null.
- `normaliseDetail(way, s)` — the one of the three for the way.
- `maskEmail(email)` — `r•••@domain`, at most 80 characters.
- `maskMobile(number)` — `01•••••••89`.
- `markOf(way, detail, keys)` — the 43-character keyed mark.
- `lock(kind, value, keys)` — the locked bytes; throws on empty or too long.
- `unlock(kind, locked, keys)` — the value back; throws on any change. Called by nothing in step 2.
- `SealedDetail` — `{ way, mark, locked, masked }`.
- `sealDetail(way, detail, keys)` — the three stored forms of a normalised detail.

`src/lib/auth/ways.ts`
- `MAX_WAYS` — 5 ways per account.
- `ContactWay` — a way as the account page shows it (masked).
- `waysOf(accountId, db?)` — an account's ways, masked.
- `accountByMark(way, mark, db?)` — `{ accountId, wayId, blocked }` or null.
- `wayUsed(wayId, db?)` — notes a sign-in by the way.
- `isRefusedMark(way, mark, db?)` — whether a deleted blocked account left this way refused.
- `CreateByWay`, `createAccountByWay({ displayName, way }, db?)` — new account with its first way; `way_taken` / `refused`.
- `AddWay`, `addWay(accountId, way, db?)` — `already_added` / `way_taken` / `refused` / `too_many` / `blocked` / `not_found`.
- `removeWay(accountId, wayId, db?)` — `removed` / `last` (passkeys + ways < 2) / `not_found` / `blocked`.

`src/lib/contrib/rules.ts`
- `PublicNameCheck`, `checkPublicName(s)` — `checkDisplayName` plus refusal of DeshMap, moderator and admin look-alikes (`reason: 'reserved'`).

`src/lib/auth/testing/e2e.ts` (tests only)
- `e2eContactKeys()` — the run's keys from `E2E_CONTACT_KEY`.
- `randomDetail(way)` — a made-up email, number or Facebook id.
- `E2eAccount`, `e2eAccount(options?)` — a signed-in member made in the database; returns its `dm_session` cookie.
- `OutboxMessage`, `readOutbox(to, { since, timeoutMs })` — the newest message to `to` and its six-digit code.
- `cleanSignup({ accounts, details })` — removes a spec's accounts, follows, codes, refused marks and outbox files.

## Fix round after review

The reviewer found no blocker or major; the four minors are fixed, tests first.

1. `checkPublicName` no longer folds the whole name with its spaces removed (that refused
   "Rajdesh Mapa", "Sadesh Mapan", "Nodesh Mapi", "সুদেশ মপা", "আদমনগর"). The name is folded into
   words (case, accents, full-width, look-alikes; camelCase split; digits as look-alikes and, in a
   second pass, as separators; runs of single letters joined) and the reserved forms are matched on
   whole words: Latin with its vowels ("desmap", "moderator", "admin"), Bangla as consonants
   ("dsmp", "mdrtr", "admn"). "DeshMap" may also be two adjacent words; two Latin words may make
   any form ("Mode-rator"), with Bangla in them only "Desh Map" (consonants alone across two words
   match too much: "মধুর তারা" would be "mdrtr"). "deshmap" and "moderator" are also refused inside
   one Latin word ("deshmapofficial"). New: 45 ordinary names that pass (the reviewer's five
   included), 22 more refused forms.
2. Mixed scripts fold to one skeleton: the Bangla letters of the reserved forms are written in
   Latin, so "ডেশ Map", "Desh ম্যাপ" and "দেশMap" are refused. Look-alikes added: ɛ, ı, l (as i);
   the comment says the list is a floor, not a wall.
3. `normaliseEmail` lower-cases, then NFC; an idempotence test over odd inputs ("A@Ǆ.com",
   "İ@example.com", decomposed accents, ǅ, Σ, ẞ). Comment: international domain names are not
   folded to punycode (two marks possible), accepted for now.
4. `normaliseFacebookId` refuses a leading zero.

Not done: no Bangla look-alike catalogue beyond the reserved forms' letters (reports and moderators
catch the rest); a Bangla word containing দসমপ inside a longer word is not refused, because
"দশমীপুর" (a place-like name) folds that way.

Checks: `rules.test.ts` + `contact.test.ts` 96 passed; `ways.int.test.ts` 13 passed; typecheck and
lint clean.

## Tokens

Roughly 210k for this card (builder); the fix round about 45k more.
