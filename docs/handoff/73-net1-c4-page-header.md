# 73 — Network step 1, card C4: page header and follower count

Checks A15–A18 (docs/specs/network-1-pages-feed/SPEC.md §4); A24 kept. Branch
`net1-c4-page-header`. Nothing deployed, no migration, nothing written to live `deshmap`.

## What changed

- `src/components/page/PageHeader.tsx` (new, server component): kind label (`page-header-kind`),
  the h1, an optional `nameNote` under it, one facts line (`page-header-facts`), Follow and Share in
  one row, the follower count from 5 up (`follower-count`), and the record line
  (`page-header-record`): SPEC §5 words for office and firm, "made from the public record" for
  place and work. `data-testid="page-header"`, `data-kind`. `NextFact` puts a middle dot before a
  fact and keeps the dot with it, so a wrapped line never ends on a lone dot.
- `src/lib/follow/count.ts` (new): `followerCount(db, kind, id)` = distinct `account_id` in
  `app.follow` for that kind and target, rows without an account not counted (index
  `follow_target`); `followerCountShown(n)` = null below `FOLLOWER_COUNT_FROM` (5) and for anything
  that is not a whole number. The header reads it per view; a failed read leaves the count out
  rather than breaking the page. Who follows is never read.
- The four pages, each `netPagesFeed() ? new : today's block` (the off branch is today's markup;
  two values were lifted into consts with the same output):
  - work: facts = stage chip + type; the official title is the header's `nameNote`; breadcrumb
    stays above; Follow/Share leave the action row, Read aloud stays there.
  - place (`PlaceHeader.tsx`; `place/[placeId]/page.tsx` needed no change): breadcrumb above,
    locator map beside the name (`aside`), facts = subtitle · population.
  - firm: facts = address; account number and debarment stay under the header.
  - office: facts = organisation · district (link kept); ministry and address rows stay under;
    the office Follow button is new (kind `office` from C2).
- `common.ts` bn/en: `page.kind.*`, `page.record`, `page.record.office`, `page.record.firm`,
  `page.followers` ("অনুসরণকারী {n} জন" / "{n} follower(s)"), `page.actions`.
- `follow.ts` bn/en (C2 review minor): `page.intro` now names offices. Nothing else there.
- Outside the touch list: `e2e/net1-following.spec.ts`. Its last step asserted that the office
  page has no office Follow button; with the switch on (it runs under `E2E_NET1=1` too) C4 adds
  one, so it now expects one button when `page-header` is present and none otherwise.

## Tests (written first; seen failing, then passing)

- `src/lib/follow/count.test.ts` (3) and `count.int.test.ts` (2): red first (module missing),
  then 3 + 2 passed. The int test writes to `deshmap_test` only, with invented targets
  `900000000000044/45` and account ids `c4-<time>-*`, and removes its own identities (follows
  cascade); 0 rows left after the run (checked).
- `e2e/net1-pages.spec.ts` (switch on, `E2E_NET1=1`): 14 failed against the old pages, then
  28 passed (14 tests × phone, desktop): one header on four pages × bn/en (kind, single h1, facts,
  Follow kind, Share, 44 px, record line, no sideways scroll), record lines, follow/undo/reload/
  Following page on all four kinds without an account, no follower text at 0.
- Switch off (no `E2E_NET1`, Playwright's own server): `e2e/{work,place,firm,office}-page.spec.ts`
  plus `net1-off.spec.ts` and `net1-following.spec.ts`: 84 passed, 4 skipped (phone-only tests on
  the desktop project), 5.7m.
- `pnpm typecheck` clean; eslint on the changed files clean.

## Screenshots (360×740, scratch folder, not committed)

`e2e-shots/header-{work,place,firm,office}-{bn,en}.png` (from the spec), `shots/after-*` and
`shots/before-*` (whole first screen, before/after), `shots/count12-*`: the count drawn with a
forced value of 12 (a local edit, reverted before commit) to see it at 5+; it sits on its own line
under the buttons at 360 px.

## Not done / for the reviewer

- A count of 5+ is not covered by an e2e test: live `app.follow` has no account rows and the e2e
  server reads live. Covered by the unit and int tests and the forced screenshot only.
- A firm with no address has no facts line (the plan names only the address); the header is
  otherwise the same.
- Pre-existing unit failures from C2, not touched here: `src/lib/follow/state.test.ts` "keys
  round-trip" and "keeps what is well formed" still expect `office` to be refused, and
  `src/lib/i18n/index.test.ts` fails on bn `follow.news.both` ('{tenders}, {contracts}' has no
  Bangla letter). Fix in a follow-up card.
- Try first: the office page with the switch on — follow, reload, /following lists it; then the
  same page with the switch off (no header, no office Follow).
