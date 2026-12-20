# 53 — Card 8a: privacy and terms pages, credits, the map's OSM notice

Branch `card-8a-legal-pages-2`, from `main` 9f9a7b4 (the first branch's commits, cherry-picked). No migration, no data change, no gate opened,
nothing written to the live `deshmap` database or the warehouse, no deploy.

**Both pages are drafts for the owner's legal check.** Every sentence was checked against the code
and config on 20 Dec 2026, not against the docs, but none of it has been read by a lawyer. The pages
themselves do not say "draft"; the "checked on" / "last changed" date (`LEGAL_CHECKED_ON` in
`src/lib/legal/facts.ts`) is what to move when the owner signs them off or changes them.

## What was built

- **`/privacy`** (`src/app/privacy/{page,content}.tsx|ts`), bn and en, twelve parts with anchors:
  reading the site (nothing to sign in, no tracker), your position (stays on the phone; the two
  switches that send it, named as the buttons say them), photos (re-encoded to WebP, metadata
  stripped after the capture day and stored place are read; the stored place goes to moderators
  only as a distance and is deleted at the decision, kept only for a vote within 300 m), what you
  send and who sees it, the device identity and passkeys, limits (12 an hour, 40 a day, 20
  waiting), following and alerts (the list stays on the phone until alerts or sign-in), corrections
  (not public), how long things are kept, cookies (all seven, with their lifetimes; none for adverts
  or tracking), other companies (Cloudflare, the browser's push service, Anthropic for AI texts
  written from public records only; nothing a visitor sends goes to any of them), and how to ask
  for removal.
- **`/terms`** (`src/app/terms/…`), nine parts: what DeshMap is, check before relying on it, no
  guarantee, notes are not accusations, using the data (CC BY 4.0, provisional; ODbL for the
  OSM-derived part), what you may send, the permission you give (free, non-exclusive; you keep the
  copyright; shown as "a citizen" until taken down), corrections and takedowns (withdraw from
  `/me`, ask on `/corrections`; official records are changed only by their office), changes.
- **Facts from the code** (`src/lib/legal/facts.ts`, server-only): every cookie (name, lifetime)
  and every "kept for" period is built from the constants the code itself uses
  (`IDENTITY_MAX_AGE_SEC`, new in `src/lib/identity`, the session, challenge, admin, preview, lang
  and theme cookies). `facts.test.ts` is a drift guard: it scans `src` for every cookie the site
  sets (`.set(X_COOKIE` and `document.cookie =`), reads the retention intervals out of
  `src/lib/contrib/store.ts`, the identity prune and `deploy/backup.sh`, the largest rate-limit
  window, and the zoom-12 tile size the road lookup uses. If someone adds a cookie or changes a
  period, the test fails until the page says so.
- `src/lib/legal/text.ts` — `legalParts()`: `**bold**` and `[label](/path)` in the prose, same-site
  paths only (tested).
- `src/lib/format` — `formatDuration(seconds, lang)`: the largest exact unit ("৪০০ দিন", "12 hours")
  (tested).
- `src/components/legal/LegalDoc.tsx` (server) draws either page; `LegalNote.tsx` (client) is the
  line "By sending, you accept these rules: Terms of use · Privacy".
- **Links**: the page footer (`footer-privacy`, `footer-terms`), the home sheet (`home-privacy`),
  `/about`'s privacy box (`about-privacy`), and `LegalNote` under the send button of the capture
  flow (`CaptureFlow.tsx`) and of every contribute form (`ContributeForms.tsx`: pin, photos,
  report), visible before the first send.
- **Credits**: `/data#licences` now lists 14 sources (adds the gazetteer's OSM place positions,
  BANBEIS, DGHS and the LGED school survey with its HDX "other" licence) and an ODbL notice
  (`odbl-notice`); `/about` has a short credits part (`about-credits`) linking there.
- **The map's credit**: `MapAttribution` now also sits on the pin picker's map (`inset`, inside its
  box), and its third link goes to `/data#licences` as "Other sources" / "অন্য উৎস" (its title names
  geoBoundaries CC BY 3.0 IGO and LGED's road lines). It has no hooks now: the home map's copy is
  rendered by `src/app/page.tsx` and handed to `HomeShell` as `attribution` (server HTML), the pin
  picker passes its own words. The work page's MiniMap already credits OSM for an OSM place hint. No
  other component draws the basemap.
- **The map route's budget**: one more `PageFrame` route made Turbopack split `/`'s app chunk in two
  (+1.5 KB gzip, 170.6 KB against the 170 KB budget, with almost no new code on `/`); paid for by the
  server-rendered credits and `MapLegend` loaded with `next/dynamic`: `/` is 169.1 KB in 11 files,
  as on main (docs/ARCHITECTURE.md "Performance budget").

## Decisions not in the brief

- The map credit's third link was "boundary sources"; it is now "Other sources" and goes to
  `/data#licences`, because the same corner now has to cover LGED's road lines too
  (`map.attribution.boundaries` and `boundariesTitle` changed in the `map` namespace, owned by the
  map session).
- Words in `common` (`nav.privacy`, `nav.terms`, `legal.beforeSend`, foundation-owned) because the
  capture and contribute clients both get `common`; the pages' titles in `about`. `messages/index.ts`
  was not touched.
- The geoBoundaries licence was written as CC BY 4.0 in the map title and a script comment; it is
  CC BY 3.0 IGO (what geoBoundaries states for its open release). Fixed in both places.
- The gazetteer's sources (OSM, BANBEIS, DGHS, LGED school survey) were not on `/data`; added,
  since their names (and OSM's positions) are shown on work pages.
- The cookie list is a definition list, not a table, so it reads at 360 px.
- The pages carry a "checked on" date instead of a "draft" mark (the brief: say draft in the
  handoff, not on the page).
- `formatDuration` added to `src/lib/format` rather than writing "400 days" by hand, so the page
  follows the constants.
- The facts drift test (above) was not asked for; it is what keeps "every sentence true" true.

## What was measured (live `pub`, 20 Dec 2026, read only)

- `pub.place_hint` by source: `osm` (ODbL-1.0) 2,462; `lged_edu` (hdx-other) 1,104, names only;
  `deshmap_pin` (public_record) 307. OSM positions are shown on the work page's MiniMap with its
  credit and never go into OCDS or the API.
- `pub.work_place` licence: null 1,330,886; `public_record` 2,809.
- `gz.source`: BANBEIS and DGHS hold names only, no positions.
- Cookies set by `src`: six through `.set(X_COOKIE` (admin, challenge, identity, lang, preview,
  session) and one in the browser (theme). Largest rate-limit window: one day (over 20 limits).
- Tests: vitest (legal facts 7, legal text 3, privacy/terms content 8, format, i18n, data, about,
  map: all pass); typecheck; lint; e2e `legal-pages`, `data-pages`, `home` on phone and desktop
  (see the card's report for the run).

## Left open (for the owner)

- **Governing law and liability**: the "no guarantee" part says "as far as the law allows"; no
  governing law, jurisdiction or address of the operator is named. A lawyer should write these.
- **The photo licence**: visitors give DeshMap permission to show their photos; whether approved
  photos are also offered to the public under CC BY (like the data) is not said. Decide, then add
  one sentence to `/terms#licence` and `/data`.
- **No way to delete an account**: a signed-in visitor can sign out and remove passkeys (not the
  last), not delete the account. `/privacy#remove` sends them to `/corrections`.
- **Gallery**: the owner ruled "live camera only"; `PhotoPicker` and `CaptureFlow` still accept a
  picture from the gallery. The pages say "a photo" without promising either way.
- **Cloudflare**: its own logs (IP addresses, request lines) are under Cloudflare's terms; the page
  says Cloudflare carries the traffic, not what Cloudflare keeps.
- **Takedown requests** go through `/corrections`, which has no "remove my photo" topic of its own;
  a visitor picks **Something else**. A dedicated topic would make the moderator's queue clearer.
- **LGED school survey licence** is still unclear (LOCATE "Licences"); it is credited with its HDX
  "other" licence and its positions are not shown.
- **ODbL share-alike scope**: OSM positions are shown on work pages beside CC BY data. The terms say
  the ODbL applies to the OSM-derived part; whether that is enough is a legal question.
- **Display name**: moderators see a signed-in sender's display name (`QueueItemCard`); the privacy
  page says so.
