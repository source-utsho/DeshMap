# 86b — net2 C10 part b: "Continue with Facebook" in the join sheet, and the way back

Branch `net2-c10b-facebook-button` (from `net2-step`, merged with it again before the last push). Card
`docs/specs/network-2-sign-up/cards/10-facebook.md`, part b, and first the five hardening points of
"From the review of part a" (B5, B20; PLAN §2 j). Part a is handoff 86.

## Hardening from the review of part a (server side, tests first, seen failing first)

1. **Test addresses only in tests.** `DESHMAP_FB_DIALOG_URL` / `DESHMAP_FB_GRAPH_URL` are read only
   when `NODE_ENV !== 'production'` or `DESHMAP_E2E=1` (`testAddressesAllowed`); the live site always
   talks to Facebook's own hosts, whatever the settings say. Tests for production, `DESHMAP_E2E` 0/1,
   development.
2. **One test of "set up".** `facebookSetUp` in `src/lib/auth/send/index.ts` now asks
   `facebookConfig(env) !== null` (plus the contact key), so `GET /api/auth/ways` cannot list Facebook
   while the start address answers 404 (a bad id, a secret with spaces, a bad test address). This is a
   two-line change in the sweep's folder, needed for the point; `send/index.test.ts` and
   `src/lib/legal/facts.test.ts` had made-up secrets that the stricter check refuses (`'not a real
   secret'`, `'made-up'`): changed to valid made-up ones, and facts.test asserts a bad id means no
   Facebook. The legal facts' Facebook claims stay true (they read the same `waysSetUp`).
3. **No redirects, small bodies.** Graph calls use `redirect: 'manual'`; a 3xx or opaque redirect is a
   failure. Bodies are read piece by piece and dropped past 64 KB (and at once when content-length
   says more), then `JSON.parse`d.
4. **A spoiled return does not end the real sign-in.** The callback checks the state before it clears
   `dm_join`: a wrong or missing state answers `#join=retry` and leaves the cookie, so the person's own
   return still works; only a matching state clears it, then the IP limit, then single use.
   `e2e/net2-facebook-request.spec.ts` (renamed test) sends three spoiled returns, checks `dm_join` is
   unchanged and no code was tried, then signs in. Seen red on the old callback.
5. **`user_id` only as a string.** A JSON number above 2^53 loses digits; it is now `bad_id`.

## What was built (part b)

- `src/components/join/FacebookButton.tsx`: **`FacebookButton`** `{ purpose: 'join'|'add', returnTo?,
  label?, disabled?, onLine, onOff?, onSignedOut?, className? }` and **`FacebookMark`** (the "f" in
  Facebook's blue, inline SVG, `aria-hidden`). One press: `POST /api/auth/facebook/start` →
  `location.assign(url)` (stays busy while the page leaves; `pageshow` from the back/forward cache
  resets it). 404 → line "not open right now" and `onOff` (the sheet drops the button); 429 → "too many
  tries, in N minutes"; 401 `signed_out` → `onSignedOut` if given; offline/network → their lines;
  anything else → "did not work, try again". No SDK, no popup, no `window.opener`, nothing from
  Facebook's servers. For C11b: `<FacebookButton purpose="add" returnTo="/me" onLine={…} onSignedOut={…} />`.
  Without `returnTo` it asks for this screen (path + query), then the path alone, then `/`, moving on
  only when the start answers `bad_return`.
- `WaysStep.tsx`: the button third, at the C6 seam, when `ways` lists `facebook`; "no code way" line
  only when Facebook is absent too. With no Facebook app the sheet says "Mobile number or email…" and
  the promise without Facebook (`join.under.no.facebook`, `join.promise.no.facebook`): nothing of
  Facebook shows (the e2e checks the whole sheet's text).
- `join-client.ts`: `Back` knows all eight outcomes; `backLine(back)` (one plain line each for `no,
  retry, refused, taken, too_many, limited`), `facebookStartLine(problem, lang)`,
  `returnCandidates(path, search)`; unit tests beside them.
- `JoinSheet.tsx`: the first line comes from `backLine(backOf(back))`; the unconditional `done` →
  "signed in" branch is gone (a stale `#join=done` on a signed-out screen opened a false "signed in");
  `readWays` decides by `signedIn`, and a signed-in return with a no (taken, too_many) says its line,
  not "signed in". Edits kept away from `finishName` (C7).
- `src/components/join/JoinReturn.tsx` (new), mounted in `FeedPane.tsx` and `src/app/following/page.tsx`
  when the switch is on and the visitor is signed in: a member who comes back from Facebook already
  signed in lands on `…#join=done` where no Join button exists to read it; it says "You are signed in."
  once and strips the fragment. One word added: `now.join.done`. (Outside the Touch list; without it the
  member's return was silent and kept the fragment — found by the e2e.)
- Words (bn, en, `join` namespace): `way.facebook`, `facebook.{no,retry,refused,taken,too.many,limited,off}`,
  `under.no.facebook`, `promise.no.facebook`. `taken` is SPEC §5's wording.
- Callback retry page (no flow cookie): its link is now `/?pane=stories#join=retry` — `/` alone mounts
  no Join button, so the link opened nothing; the feed pane has one.

## Tests

- `pnpm typecheck`, `pnpm lint`: clean.
- `pnpm vitest run src/lib/auth/facebook.test.ts src/lib/auth/join-proof.test.ts src/lib/legal src/components/join src/lib/i18n src/lib/auth/send` after the merge: 15 files, 187 passed.
- `E2E_NET2=1 E2E_PORT=3246 pnpm test:e2e e2e/net2-facebook-request.spec.ts e2e/net2-facebook.spec.ts e2e/net2-join.spec.ts`: 70 passed, 14 skipped (the request spec runs on desktop only), before and
  after the merge with `net2-step`. The new spec alone: 14 passed per project.
- `E2E_PORT=3246 pnpm test:e2e e2e/net2-off.spec.ts`: 12 passed.
- New `e2e/net2-facebook.spec.ts` (both projects, bn and en; IPs 198.51.100.160–179; made-up ids,
  cleaned by `cleanSignup`): new person → button third → fake Facebook in the same tab (no popup) →
  yes → name step → signed in, account `made_by facebook`; no → ways with the line; refused mark →
  the line after Facebook's yes; no flow cookie → 400 retry page in both languages, no script, its link
  → ways with the retry line; `taken`/`too_many`/`limited` lines; stale `done` signed out → ways, no
  line; start 429 and 404; a member signs in → "You are signed in.", fragment gone; way off
  (`page.route` on `/api/auth/ways`) → no button, no "Facebook" on the sheet. Every test checks that the
  only other host contacted is the fake, and only its dialog.

**First-load JS of `/`** (prod build, `next start`, map-budget's method, switch off): before (commit
7babf30) **173,411 B = 169.35 KB**, after **173,421 B = 169.36 KB** of 170 KB. map-budget prints them as
169.3 and 169.4 (rounding). The +10 B is one first-load chunk naming the renamed lazy chunks; the
button, the words and JoinReturn are all in the lazy feed/sheet chunks.

**Screenshots** (scratch `…/scratchpad/net2/c10b/shots/`, not committed; `JOIN_SHOTS=<dir>` writes them
again): `{phone,desktop}-{bn,en}-` + `1-ways-facebook`, `2-name-after-facebook`, `3-back-no`,
`4-back-refused`, `5-retry-page`, `6-retry-link-ways`, `7-back-taken`, `8-back-too_many`,
`9-back-limited`, `10-start-429`, `11-start-404`. Looked at all phone ones: no clipping, 44 px buttons.

## Accepted as they are (card)

- `dm_join` has no `__Host-` prefix: it must work on plain http in the tests.
- A state used in the last minutes before 00:00 UTC could pass the single-use check twice (the day
  window turns); Facebook's single-use code still stops the replay.

## Left for others / worth a look

- `#join=taken` / `too_many` come back on `/me` for "add" (signed in): AccountPanel has no Join button
  there, so C11b's screen must read them (`backLine` gives the words).
- The return lines use the sheet's red answer line; "no" is the person's own choice, a calmer tone may
  suit it better (design call).
- "Share on Facebook" (share menu) still shows when no Facebook app is set up: it is sharing, not
  sign-in, and not this card's.
- The "f" path is drawn from Facebook's mark (circle and f); compare it once with Facebook's brand
  resource file before launch.

Rough tokens for this card (hardening + part b): about 190k.
