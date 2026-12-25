# 90 — Network step 2, card C14: the docs for the switch going on

Card `docs/specs/network-2-sign-up/cards/14-docs.md` (PLAN "C14"). Branch `net2-c14-docs`, cut from
`net2-step`. No code. Every name, number and answer below was checked in the code on the branch
(the file opened), not taken from the plan or the handoffs alone.

## What was written

- `docs/ARCHITECTURE.md`
  - Module map: one row for sign-up (the `src/lib/auth` files, `send/`, the `/api/auth` addresses,
    the callback, `src/components/join`, `SignupCounts`); the switches row names `netSignup()`.
  - "Server helpers": `netSignup()` / `signupLive()`; every sign-up rate-limit bucket with its
    number and key (`code:ip`, `code:check:ip`, `code:mark`, `code:mark:day`, `facebook:state`,
    `pos:acct`, `pos:ip`, `way:acct`; `auth:ip` for join, area, delete, Facebook; `code:not_known`).
  - "Contributions, accounts and moderation": the account is no longer "no phone or e-mail" with the
    switch on; "the last passkey" became the last-way rule as `removePasskey`/`removeWay` hold it.
  - New section **"Sign-up (network step 2)"** after it: files, every address with its body, answers
    and limit, migration 161 table by table, marks and locked values (one secret, HKDF salt and info,
    what is a keyed hash, what is encrypted, what is in clear, the version byte, the warning that
    changing the key locks members out), codes, the join proof, daily stops, the four senders and
    when `screen` is allowed, the screens and which are lazy chunks, the map's start, deleting, the
    console, the e2e set-up and the `app.send_count` rule.
  - Its sub-sections **"Switching sign-up on and off (operator)"** (what must be true first, on and
    off, what the owner supplies and which setting it goes in, Facebook's needs, "proved against
    fakes only") and **"Known, not built"**.
  - "`app` schema and migrations": 161 in the 150–199 row; 151, 160, 161 marked applied to `deshmap`
    (checked read-only in `app.schema_migration`: 151 on 20 Dec, 160 and 161 on 24 Dec).
  - "Backups and restore": the contact key is not in the backup, and why it must be kept apart.
  - "Development": the `E2E_NET2=1` paragraph (points to the section). "Performance budget": the step's figures.
- `docs/SPEC.md`: Routes (`/me` row, `/auth/facebook/callback`, a "Network step 2" switch paragraph
  saying what off is); §1 a "Keep my area where I am" sentence added **after** the owner's
  position paragraph (that paragraph untouched); §8 a new "Accounts" bullet (joining, name, area,
  `/me`, delete, block, switch off); §9 the area and "here" follows; "Not in this build" no longer
  lists phone sign-in (it lists sign-up by a number outside Bangladesh, SPEC §6).
- `docs/DESIGN.md`: "Components": Join sheet (with ways, code, area), Ways list on `/me`, Delete
  account. "Words": where the step's words live, the rule words, the two position keys.
- `docs/specs/README.md`: step 2's state. `docs/README.md`: a task row for sign-up; sizes updated.
- `.env.example`: every setting sign-up reads, one note each, made-up values only. The full list from
  `grep -rhoE "DESHMAP_[A-Z0-9_]+"` over `src/lib/auth`, the auth routes, the callback, `switches.ts`,
  `gate.ts` and `src/components/join`: nothing new invented, nothing missing.
- PLAN §9 not touched.

## Where the code differs from the plan or the spec (the docs follow the code)

1. `wrong_code` is **400** on `code/check` and **422** on `way/add`; `not_set_up` is **400** on
   `code/send` and **409** on `way/add` (handoff 87 asked the orchestrator to align them; not done).
2. More Facebook outcomes than PLAN §2 j: `refused`, `too_many`, `limited` as well; no flow cookie
   answers a 400 page, not a redirect.
3. `finishSignIn` is not in the account's transaction (account + way are one; the session follows).
4. Limits the plan did not name: `pos:ip` 600/h (plan left it open), `way:acct` 20/h, `facebook:state`;
   `way/add` uses `code:check:ip`; `here` uses `pos:ip`.
5. `POST /api/auth/account/delete` needs the body `{ confirm: true }` (plan: no body).
6. `refused_mark.reason` is the fixed word `blocked`, not the moderator's text.
7. `deleteAccount` also deletes the account's pending `login_code` rows and takes the follow lock.
8. `here-now.ts` reads its own low-power fix a minute after the last; it does not listen to the live
   map's watch (PLAN §2 n).
9. The `file` sender works only outside a production build or with `DESHMAP_E2E=1`; the fake
   Facebook addresses likewise.
10. Postmark's "will not send" and Alpha SMS 416/420 are `refused`; a timeout is `not_known` (the code
    is kept), which the plan did not have.
11. Bangla spelling: the sheet and `/me` use ইমেইল (SPEC §5), Privacy and Terms ই-মেইল (C13's
    sweep): two spellings on the site. Written as is in DESIGN "Words".

## What could not be written yet

`84b-net2-c8b-c9b-c11c-position-screens.md` landed while this card waited and was merged in: the
position screens (`WhereIAm`, `HereToggle`, `AreaChooser`, `AreaRow`, `PositionRow`,
`PositionWords`), Add Facebook on `/me`, the `byHand` rule that clears `auto`, and its JS figures
(`/` 169.5 KB of 170, `/me` 172.6 KB) are in ARCHITECTURE and DESIGN; SPEC §1 and §8 were checked
against it and hold.

`91b-net2-c15b-sheet-sweep.md` had **not** landed after a 25-minute wait (its branch exists, not
merged). Its branch log says the Alpha SMS balance is now asked "once by the documented GET": the
ARCHITECTURE sender bullet still says it is asked by POST and that this is unconfirmed. Its other
items (sheet fit, passkey lines, kept preview code, WebOTP stop/restart, words per ways, a sheet
whose chunk failed) may touch DESIGN "Join sheet"; not checked.

## Open points recorded ("Known, not built" in ARCHITECTURE)

- A sign-in on `/following` itself shows the account's list there on the next visit: still true
  (`FollowingView` takes the server's list only on mount; the sheet's `shareFollows` sends waiting
  changes, which are answered with the list, but with none waiting nothing is pulled).
- With sign-up on, `/me` offers a new person only the Join sheet (no name-plus-passkey account).
- Terms and `checkPublicName` do not reserve offices or officials.
- A signed-in member can make a second account through the join addresses.
- Added: Alpha SMS reasons are not stored by day; a blocked account whose marks are not refused
  still signs in by a code.

## For the reviewer: check against the code first

1. The address table in ARCHITECTURE against each `route.ts` (statuses and types).
2. The bucket list against `src/lib/contrib/limits.ts` and `code.ts` `NOT_KNOWN`.
3. The marks and locked values bullets against `src/lib/auth/contact.ts` (salt, info, AAD, layout).
4. `.env.example` against the grep above.
5. ARCHITECTURE is now about 136 KB, past docs/README's 100 KB mark: not split here (not this card's
   files to move); the next session that touches it should split it (sign-up and contributions are
   the natural part to move out).

## Checks

No docs test exists for these files (the tests that read docs read DATA.md and AI.md). Nothing that
`pnpm typecheck` or `pnpm lint` reads was touched, so they were not run. No server, build or e2e.

## Tokens

About 280k (one context window).

## Second pass (25 December 2026, after the review and C15 parts b, c, d)

Merged `origin/net2-step` first (C15b, C15c with its fix round, C15d), then the card's nine points,
each checked in the code:

1. **Addresses intro.** Rewritten by group, as the routes run: code, join, area, position, here
   (POST) and delete check own page after `guardWrite`; `way/add` and `way/<id>` have no own-page
   check and take `way:acct` after the sign-in check; `facebook/start` answers 404 when Facebook is
   not set up before `guardWrite`; the two GETs check only the switch.
2. **`docs/SIGNUP.md`** (new, 29 KB) holds all the sign-up detail; ARCHITECTURE keeps a short
   section that points to it (ARCHITECTURE 138 → 114 KB, still past the 100 KB mark it was past
   before this step: 113 KB). `docs/README.md`: SIGNUP in the map, every doc size recounted, the
   total (over 700 KB) and the handoffs (780 KB) corrected. References in SPEC, specs/README and
   `.env.example` point to SIGNUP. `CLAUDE.md` not changed.
3. **Table.** `code/check` 400 `not_set_up`; `position` 400 `invalid`; the identity 429 on
   `code/check`, `join/finish`, `area`, `position`. **Not on `way/add`:** it never calls
   `identityOrRefusal` (the review listed it; the code does not). `way:acct` 429 on both way rows.
4. **Buckets.** Says which are defined in `limits.ts` and that `code:mark` / `code:mark:day` are keyed
   by `<way>:<mark>` and applied in `code.ts`; `code:not_known` is defined in `code.ts`.
5. **`DESHMAP_ORIGIN`** must be set for Facebook (both addresses use `siteOrigin(request)`): the
   Facebook paragraph, the operator steps (new step 3), the owner table and `.env.example`.
6. **SPEC §1**: the owner's paragraph is back line for line as before C14 (`git diff 3a1dea4`
   shows no removed line there); "Keep my area" starts on its own line after it. The area from a
   position is worded as `placeAtPoint` answers: the upazila, else the city corporation, else the
   district; the union or pourashava offered (SPEC §1, DESIGN, SIGNUP).
7. **Known, not built** updated: the `/following` point is settled (C15d `pullFollows`); `/me` has
   `net2-me-budget.spec.ts` with placeholder limits (168 / 175 KB); the other-device point now reads
   as the code is after C15c's fix round (asks before every send: nothing leaves the phone, it stops
   at its next due send); added: a blocked member signs in by code but not by Facebook.
8. **C15 b/c/d**: Alpha SMS balance (POST, then once the documented GET, both `no-store`, 2 s);
   sheet fixes (chunk-failed dialog, lines kept laid out, ways words per set, preview code kept per
   address, passkey lines, WebOTP stop, `#join=name` only with `joining`, signed-out area step,
   `pullFollows`, `JoinReturn`); `joining` on `GET /api/auth/ways`; `GET /api/auth/here`; the
   `dm-here-stop` BroadcastChannel and the ask before every send (C15c fix round, merged: written
   as the code now is); `resend` on follow ops; the give-back on `way:acct`; SPEC §5's "what is kept"
   line in DESIGN's area step; the `/me` budget spec; Facebook test addresses loopback only.
9. HKDF, WebOTP, `debug_token` and associated data are explained in plain words at first use in SIGNUP.

Tokens for the second pass: about 150k.
