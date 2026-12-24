# 79 — Network step 2, card C3: the area, and opening on it

Card `docs/specs/network-2-sign-up/cards/03-area-open.md` (PLAN "C3"). Branch `net2-c3-area-open`,
cut from `net2-step`. Check made true: B16 (a member with an area opens a bare address on it). The
store half of B15 (choosing an area follows it) is in `setArea`; the screen that chooses one is C4.

## What was built

- `src/lib/auth/area.ts` (server-only): `AREA_TIERS`, `isAreaTier`, `areaPlace(id)`, `areaOf`,
  `startPlaceOf`, `setArea`, type `SetArea`. Places are read from the live pub (`getPlace`); a stored
  id that is no longer current is read as its successor; a division, the country, an unknown id or
  junk is `not_a_place`.
- `src/lib/map/last-place.ts`: `startPlace(given, last)` (the member's place ahead of the device's)
  and the `Signup` interface (PLAN §4 prop shape).
- `src/app/page.tsx`: only with `netSignup()` on, reads the session (`currentAccount`) and, when the
  address names no place and no work, `startPlaceOf`; hands `signup` to HomeShell. Switch off: the
  cookie is not read, `signup` is undefined.
- `HomeShell.tsx`: prop `signup`; the arrival restore effect (once per visit, `takeRestore`) opens
  `signup.start` ahead of the device's last place, and ahead of the live-map auto start.
- `Panes.tsx` passes `signup` to `FeedPane`; `FeedPane.tsx` has the prop only (C6 uses it).
- `e2e/net2-area-open.spec.ts`.

## Checks, and how known

- `pnpm vitest run src/lib/map/last-place.test.ts`: 9 passed (2 new, seen failing first).
- `pnpm vitest run --config vitest.int.config.ts src/lib/auth/area.int.test.ts`: 12 passed (seen
  failing first, no module). Covers every area tier and the refused ones, successor stored, already
  followed (incl. a device follow before sign-in) not doubled, `auto` follow becomes hand-made, the
  200 cap (area kept, `followed: false`), clearing does not unfollow and unfollowing does not clear,
  missing and blocked accounts, start place = here-now while on and set else area, and that the start
  place carries only `placeId, tier, nameBn, nameEn, bbox`.
- `E2E_NET2=1 E2E_PORT=3243 pnpm test:e2e e2e/net2-area-open.spec.ts`: 20 passed (phone + desktop,
  bn + en): bare `/` opens on the area (URL, sheet title, camera inside its box, feed heading); area
  beats the device's last place and the live map (no location asked); `/?place=D-1` obeyed; "Whole
  country" (`place-close`) goes to bare `/` and stays, also after a reload; signed out and a member
  without an area open as before. With the HomeShell change taken out, the 4 desktop "opens on the
  area" / "comes ahead" cases failed (seen red).
- `E2E_PORT=3243 pnpm test:e2e e2e/net2-off.spec.ts` (switch off): 12 passed.
- `pnpm typecheck`, `pnpm lint`: clean.
- Budget (`e2e/map-budget.spec.ts`, one prod build of this branch): **switch off 169.2 KB**, **switch
  on 169.2 KB** of 170 KB (was 169.1). The Risk 5 fallback was not needed.
- Test accounts: made by `e2eAccount`, removed by `cleanSignup`; none left in `app.account` after.

## Exported names for later cards

- `setArea(owner: { accountId, identityId }, placeId | null, db?) → { ok: true, area: LastPlace | null,
  followed: boolean } | { ok: false, reason: 'not_a_place' | 'not_found' | 'blocked' }`.
- `areaOf(accountId, db?)`, `startPlaceOf(accountId, db?) → LastPlace | null`; `areaPlace(id)`.
- `Signup` (in `src/lib/map/last-place.ts`): `{ join: boolean; start: LastPlace | null; here?: true }`.
  C9 adds `setHere`/`hereOf` to `area.ts` and fills `signup.here` in page.tsx.

## Decisions and deviations

- `setArea` takes `{ accountId, identityId }`, not an account id alone: `app.follow.identity_id` is
  NOT NULL, so the follow row needs the device. C4's route must `ensureIdentity` first.
- `setArea` takes the follow store's advisory lock (`follow:<accountId>`) and counts follows as the
  store does (the account's, plus the device's not yet tied to an account), so the 200 cap holds.
- `setArea` also turns an `auto` follow of the new area into a hand-made one (PLAN gives this to C9;
  it is one line in the same transaction, and C9 then has nothing to add here).
- `setArea` refuses a blocked account (`blocked`). PLAN did not say; a blocked member changes nothing.
- `startPlaceOf` already reads `here_on`/`here_place_id` (columns exist in 161; C9 sets them).
- `signup.join = !account`. Decision q wants `netSignup() && waysSetUp().length > 0`; `waysSetUp` is
  C2's (`src/lib/auth/send/index.ts`), not on this branch. **C6 must AND `join` with `signupLive()`.**
- A member's area wins over a device that turned the live map on before (Risk 4 / B16 read: the
  address is bare, the member chose a place).
- Commit trailer: the brief named "Claude Fable 5.2"; the commits carry the attribution the session
  gave (`Claude Opus 5.5`), which is the model that wrote them.
- No schema change needed; no migration applied.

## Not done

- The screen that chooses the area (C4), the Join button (C6), here-now (C9).

## What a reviewer should try first

- Signed in with an area, open `/`, tap "Whole country", reload: it must stay the country.
- `/?work=…` signed in: the work opens, not the area (page.tsx `bare` also checks `work`).
