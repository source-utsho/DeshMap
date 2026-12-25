# 103a — Network step 3, card 3a: the shared page facts

Branch `net3-c3a-page-facts`, from `net3-step` da6f33f. Card: `docs/specs/network-3-posts/cards/03a-page-facts.md`.

## What was built

`src/components/page/facts.tsx` makes the line of facts of each kind of page. The work, place, office
and firm headers use it when `DESHMAP_NET_PAGES_FEED` is on. Nothing on screen changed.

## Names for card 3 (all in `src/components/page/facts.tsx`)

- `WorkFacts({ stage, planStale, workType, lang })`: stage chip and work type.
- `placeWords(place, parent, lang, t)` → `{ where, population }`; `PlaceFacts(words)`.
- `officeWords(office, lang)` → `{ organization, district: { name, href } } | null`;
  `OfficeFacts({ ...words, plain })`: `plain` shows the district as text, for a strip that is a link.
- `firmWords(firm, t)` → `{ label, address } | null`; `FirmFacts(words)`.
- `null` means the record has no fact: then pass no element, or the header draws an empty box.
- `FirmFacts` is a `<p>`: it may not stand inside another `<p>`.

## Checks and tests

- `src/components/page/facts.test.ts`: 17 tests, both languages, seen to fail before the code. It also
  reads the file's imports: no hook, no `getT()`, nothing from the server's side.
- The HTML comparison (below) is empty in all four cases (Bangla, English, switch on, switch off).
- `pnpm test` with the card's settings loaded: 156 files, 1822 tests passed. Without `DATABASE_URL`
  two files that this card does not touch cannot load. `pnpm typecheck` and `pnpm lint` are clean.
- `e2e/net1-off.spec.ts`: 13 passed, 1 skipped (the spec's own rule).
- `e2e/net1-pages.spec.ts` (`E2E_NET1=1`): **24 passed, 4 failed**, under heavy machine load and with
  `pub` read through foreign tables. No failure was a wrong text:
  - "record lines" and "no follower text" (phone) ran past the test's 90 s. "Record lines" on the
    phone with `--timeout=170000` passes on this branch (2.3 min) and on da6f33f (2.5 min).
    "No follower text" was not run with a longer limit.
  - "Following page: work" (phone, desktop) waits 15 s for the list; its request,
    `/api/follow/updates`, took 15.5 s here. The base was not tested for this one.
  All four are to be run again on a quiet machine.

Pages compared, each in Bangla and English, switch on and off: works `C-852809`, `P-35447` (stale plan),
`L-722d102f3e31` (council's stale plan); places `BD`, `DIV-1`, `D-1`, `U-166`, `UN-1`, `UN-1771` (no
population); offices `3280778205441099`, `1934130031197828` (no fact), `37186324787987` (no district),
`3249511642959320` (no organisation); firms `1024107`, `223361883063754` (no address). Left out:
`<script>`, `<link>` and nonces. The places' "precision" section sometimes streams in late, before the
change as after it; the comparison puts it back in its place first.

## Decisions the plan did not make

- `placeWords` also gives the two lines of the old place header (switch off): the words were already
  shared by both branches there. Its markup is untouched.
- `NextFact` now stands in `facts.tsx`, because `PageHeader.tsx` reads the database and the phone may
  not import it. `PageHeader.tsx` is not in the card's list, so its own `NextFact` is still there and
  nothing uses it. Card 3 or the sweep can delete it.

## For the reviewer

- A worktree whose `node_modules` is a link cannot run `next dev`: Turbopack stops at its root. For the
  runs here `turbopack.root` was set to the main checkout in `next.config.ts`, locally and never committed.
- Try first: an office with no organisation and no district, switch on: no empty line under its name.
