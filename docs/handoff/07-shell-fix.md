## Shell review fixes: handoff

All 3 major findings and all 9 minor ones are fixed. Final results:
- `pnpm typecheck` and `pnpm lint`: clean, 0 warnings.
- `pnpm test`: 167 tests in 11 files pass.
- `pnpm build`: OK.
- `pnpm test:e2e` against dev: run twice in a row, 57 passed, 0 failed, 13 skipped on purpose (phone-only or desktop-only tests).
- `E2E_PROD=1 pnpm test:e2e` against a production build: 57 passed, 13 skipped.
- Servers: 3220 and 3221 are free. Every server I started is stopped. The `next start` on 3210 is not ours and I left it alone.

### Deviations, and doc lines I could not write (docs/ is not in my paths)
Nothing in SPEC or DESIGN is now untrue. Please add these lines:
- **DESIGN "Layout":** "A tap on the handle or anywhere on the sheet header (except its own controls) moves the sheet to the next stop."
- **DESIGN "The map":** "Bangladesh first: below zoom 8, places abroad are drawn at 13 px in a quieter ink and placed after Bangladesh's; at the country view only Kolkata is named abroad; foreign states appear from zoom 7. Below zoom 6 the eight division capitals come from DeshMap's own small source, because the zoom-5 tiles lack Sylhet and Mymensingh."
- **CLAUDE.md "Commands":** `E2E_PROD=1 pnpm test:e2e` runs the e2e tests against `next build && next start` (stop `pnpm dev` first). `pnpm audit:deps` checks dependency advisories.
- **eslint.config.mjs** (not mine): add `playwright-report/**` and `test-results/**` to `globalIgnores`.
- **i18n shape change:** an English message may now be `{ one, other }`, chosen by the value `n`. `t()` and `useI18n().t` are typed per key: a key with placeholders will not compile without its values.

### Per finding
1. **Data layers did not run on first load (major): fixed.**
   - The new `src/lib/map/style-setups.ts` (with tests) runs setups on MapLibre's `style.load`. That fires on the first style before tiles arrive, after a restyle by diff (inside `setStyle`) and after a rebuild.
   - `onStyle` and `setSelectedPlace`/`setFilters` now use a ready flag instead of `isStyleLoaded()`. A diff that changes nothing marks the style ready again.
   - The comment in `data-layers.ts` is updated: `addDataLayers` must be safe to run twice (check `getSource` first).
   - Tested by 6 unit tests, plus an e2e test where a setup registered on a ready map runs at once, runs again after a theme restyle, and its source exists again.
2. **A soft URL change rebuilt the map (major): fixed.** The MapView effect now depends on the strings `fonts.bn` and `fonts.latin`. A new e2e test sets zoom 11, calls `router.replace('/?stage=tender_open')`, and checks that the map instance and canvas are the same and the zoom is still 11. I put the old code back briefly and the test failed, so it does catch the bug.
3. **Service worker and offline (major): done.**
   - `public/sw.js` is plain JS, about 200 lines.
     - Pages: network first, saved as they arrive. Offline, the saved copy is served. A page never saved gets `/offline`, whose stylesheets are saved with it.
     - `/_next/static`, icons and manifest: network first, saved.
     - `/basemap` tiles: saved copy first. Tilesets are dated and never change.
     - Nothing else is handled: API, RSC payloads, non-GET and Range requests go straight to the network. `/me`, `/admin`, `/contribute` and `/api` pages are never saved.
     - Cache caps: 40 pages, 400 assets, 1,500 tiles.
     - Navigation preload is on; the worker takes over open pages (`skipWaiting`, `clients.claim`). The comment at the top says how to switch it off for everyone.
   - `src/lib/offline/register.ts` registers it after the page's `load` event, from `Providers`. In production only, on a first visit the page tells the worker what it already loaded, so it is saved too.
   - The new route `src/app/offline/page.tsx` says "not saved yet" in both languages (it is saved once and the language may change later). It is noindex and works with plain links and no script.
   - `next.config.ts` sends `Cache-Control: no-cache` for `/sw.js`.
   - The banner now has two texts: "showing saved information" while the worker controls the page, otherwise just "No internet".
   - Tested by a unit test of the routing rule (runs `sw.js` in a Node vm) and by `e2e/offline.spec.ts`. In production the e2e test checks an offline reload that comes back to life, shows the banner, and draws the map from saved tiles.
   - A manual check against `next start` also passed: an offline reload straight after the very first visit worked on phone and desktop.
   - In dev, a page loaded offline never starts its scripts (the dev client waits for its live-reload connection), so in dev the tests check only the saved HTML.
4. **India had more labels than Bangladesh: fixed.**
   - `style.ts` splits Protomaps' locality layer in three: localities abroad (below, so placed last), Bangladesh's localities, and the 8 division capitals as a small GeoJSON source below zoom 6.
   - Foreign states (Tripura, Mizoram, …) wait until zoom 7. Foreign country names and dots use the quieter ink.
   - On the phone's first view, all 8 capitals are named and only Kolkata abroad (e2e test). Chattogram and Sylhet put their names left of the dot so they no longer run off a 360 px screen.
   - "In Bangladesh" is decided by `script == "Bengali"`, used below zoom 8 only. I checked it against the COD-AB country outline for all 308 localities and regions in this extract's zoom 6–8 tiles. The script rule got every one right; a simplified outline misplaced two border towns. **Re-check this when the basemap extract changes.**
   - Camera fit: unchanged. On a 360 px phone the fit is already limited by the country's width, with a 12 px margin.
5. **Label contrast: fixed.** New colours: labelRegion `#6e675b`, labelRoad `#6f685b`, and new labelAbroad. I also found and fixed water labels in light mode: 3.64:1 against their water halo, now `#245f75`. A unit test checks every label colour is at least 4.5:1 against its halo and the paper, in both themes.
6. **Touch targets: fixed.**
   - Sheet handle: 44 px to the finger, still a 24 px band to the eye; the lower 20 px lie over the title row, and the language link stays on top. The focus ring now goes round the pill.
   - Pill colour is now `color-mix(muted 70%, bg)`, at least 3:1 (unit test).
   - A tap anywhere in the header that is not a control moves the sheet a stop.
   - Toast dismiss: 44×44. Attribution and breadcrumb links: 44 px tall hit areas.
   - An e2e test checks all of these.
7. **Banner covered the controls: fixed.** The banner publishes its height as `--offline-banner-height`. The pill, near-me button and toasts move down below it; on desktop it covers the map area only. The camera's top padding grows by 32 px while offline (an approximation). Checked in e2e.
8. **Focus order: fixed.** The DOM order in HomeShell is now: search, near-me, layers, sheet, map, attribution. `.dm-map` gets `z-index: 0` so the visual stacking stays the same. An e2e test checks the order with the Tab key.
9. **i18n: fixed.** Numbers in messages go through `formatNumber` (grouped, real minus sign, up to 2 decimals). English has a plural form: "1 work". Values are typed per key.
10. **Formatter time zone: fixed.** A date-time with no zone is read as Dhaka time; the new `toInstant()` does this and `formatAgo` uses it. A blank amount string now gives "—". Tests run under 4 different time zones; I confirmed the old code would have failed them.
11. **agentUpgrade: kept `false`.** I added `pnpm audit:deps` (`pnpm audit --prod --audit-level=moderate`) and ran it: no known vulnerabilities. The comment in `next.config.ts` explains why.
12. **Nits: fixed.**
    - The English placeholder is now "Find a place or work"; it fits at 360 px (screenshot checked).
    - The `globals.css` comment now points to `tokens.test.ts`.
    - Styleguide screenshots: the real cause is Chromium's software renderer (8,192 px texture limit), not the mobile emulation; 1× scale still repeated. `fullPageScreenshot()` in the fixtures now captures in slices and joins them with sharp. Checked: the bottom sections now appear.

### Measured
- JS on `/` against `next start`: 153.3 KB gzip in 8 files (not counting the noModule polyfill), within the 170 KB budget. It was about 152 KB before.
- HTML of `/`: 46 KB, 8.6 KB gzip. That is what the worker downloads again on a first visit.
- LCP: still not measured.

### Screenshots (looked at)
In `e2e/screenshots/`: the home screenshots (bn light and dark, en light, desktop), `offline-banner-*`, `offline-reload-*` (production), `offline-unsaved-*`, and the bottom slices of the styleguide screenshots.

### Files
- New:
  - `public/sw.js`
  - `src/app/offline/page.tsx`
  - `src/lib/offline/register.ts` and `src/lib/offline/sw.test.ts`
  - `src/lib/map/style-setups.ts` and its test
  - `e2e/offline.spec.ts`
- Changed:
  - Map: `engine.ts`, `MapView.tsx`, `src/lib/map/style.ts` and `style.test.ts`, `palette.ts`, `data-layers.ts` (comment only)
  - Shell and components: `HomeShell.tsx`, `OfflineBanner.tsx`, `Sheet.tsx`, `Toast.tsx`, `PlaceBreadcrumb.tsx`, `Providers.tsx`
  - Styles and styleguide: `globals.css`, `styleguide/page.tsx`
  - Libraries: `i18n` (`index.ts`, `bn.ts`, `en.ts`, tests), `format/index.ts` and its test, `tokens.test.ts`
  - e2e: `fixtures.ts`, `home.spec.ts`, `sheet.spec.ts`, `language-theme.spec.ts`, `styleguide.spec.ts`
  - Config: `playwright.config.ts`, `next.config.ts`, `package.json`
- Database: no changes. I only read `pub.place` (the BD outline) for the check in finding 4.

### Left or doubtful
- The worker also registers in dev. It is network first, so a developer never sees a stale page while online.
- Pages are saved under their URL including `?lang`; the language cookie is not part of the key. There is no timeout for a connection that hangs without failing.
- Cache trimming is not covered by any test.
- One e2e test uses `window.next.router.replace`, which is Next.js's internal router handle.
- The feed and work pages do not exist yet. Once they do, they will be saved as visited, which covers SPEC §11's "last viewed place / recent works".
