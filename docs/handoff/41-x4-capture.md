# Round 2, X4: citizen confirmation, capture and Find it (branch `x-capture`)

What this adds:
- **Method 8 of docs/LOCATE.md**: "Is this the site?" answered yes / no / not sure about a work's pin
  or road line, moderated, and counted.
- **The capture flow** the camera's shutter will open.
- **The "Find it" list** behind the live map's chip.

Each part is described as built here:
- the rules: docs/LOCATE.md "Method 8";
- the screens: docs/DESIGN.md "Capture and Find it", in its "As built" note;
- the code map: docs/ARCHITECTURE.md "Site answers", "Capture and Find it", the migration table and
  "i18n".

## What was built

### The answer (migration `db/migrations/142_site_confirm.sql`, contributions range; I took 142 as briefed)

- **`app.contribution`** gains:
  - the kind `confirm`;
  - `place_key`, `answer` (`yes` | `no` | `not_sure`) and `input_hash` (for agent rows later);
  - `accuracy_m` on pins, for "Pin it here".

  Checks: a confirm row has a key and an answer and never a position.
- **`app.site_photo_vote`**: an approved photo set taken within 300 m of a pin. Only the distance is
  kept, not the position.
- **The view `app.site_vote`**: approved answers, plus the photo yeses of sets still approved.
- **`app.site_outcome(yes, no)`**: the rule.
- **`app.site_tally(record_ids)`**: the tally per site of one work. Each person counts once: the
  account, else the device; the latest answer counts; an explicit answer wins over the same person's
  photo.

### The rules in TypeScript

`src/lib/contrib/confirm.ts` is pure and safe in the browser. It holds:
- `placeKey`, the site keys (see LOCATE: `typed:<lng e6>:<lat e6>`, `citizen:<id>`, the feature id,
  `road:`, `stretch:`);
- `siteOutcome` and `tallyVotes`;
- `shouldAsk`: ask when there is no position, or within 300 m plus the fix's accuracy (capped at
  100 m);
- `pinHereBlocked` (50 m at most) and `photoYesVotes`.

### Sending and moderating

- **`POST /api/contrib {kind:'confirm', recordId, placeKey, answer}`**. The key must be one the work
  page shows, otherwise it is refused with `no_such_site`. A person has one waiting answer per site,
  otherwise `409 already_answered`.
- **Pins carry `accuracy`** (at most 50).
- **Approving a photo set** records photo yeses. The moderate route passes `sitesOf` (the work's pins
  from `getWork`) to `moderate()`, which writes `app.site_photo_vote` before it clears the photo GPS.

### Showing it

- **`getWork`** gives every place a `placeKey` and a `confirm` tally, through
  `src/lib/contrib/sites.ts` `withSiteAnswers`.
  - While the gate `citizen_confirm` is open, a confirmed site gets `basis: 'confirmed'` and a disputed
    one is left out (`sitesHidden`; `bestPrecision` is recomputed).
  - `WorkFull.sitesGateOpen` is new.
  - On a database without 142 it falls back quietly (error 42P01), so `deshmap` keeps working before
    the integration migrates it.
- **`basisOf(precision, evidence, how)`** and **`BASIS_SQL`** read `how.confirm.state = 'confirmed'`,
  which is what the build writes.
- **`HowWeKnow`** adds:
  - "সঠিক স্থান · ২ জন নিশ্চিত করেছেন" plus who confirmed;
  - "being checked" (one no, gate open);
  - "a pin was taken off" (live, and the build's `site_disputed` row);
  - the link "এটাই কি জায়গাটি? জানান" to `/contribute/<id>?add=confirm`.
- **The contribute page** has a fourth tab, "জায়গা যাচাই", shown only when the work has a site. The
  work page's entry lists it first.

### Moderation screens

- **The queue card** shows:
  - the answer and the site in words;
  - whether the site still exists;
  - the approved answers so far, and the rule.
- **A photo near a pin** says "approving it counts as one yes".
- **A "Pin it here" pin** shows its accuracy.
- **`/admin/sites`** (new tab "প্রশ্নে থাকা জায়গা") lists sites with an approved no, marked "look again"
  or "pin hidden". It says when the gate is closed.
- **`/me`** cards show the answer.

### Capture (`src/components/capture/`)

- **`CaptureFlow.tsx`** is one screen:
  - the photo;
  - which work (the nearest with a site within 300 m chosen already, up to 5 others, search);
  - the tag;
  - "Is this the site?" (`SiteConfirm`), or "Pin it here" (off by default, disabled without a
    position, refused past ± 50 m), shown with `HereDot`, an SVG drawn on the phone with no tile
    fetched.

  **Nothing is sent before "পাঠান"; the photo is uploaded then too.** The answer and the pin go as
  their own items after the photo set.
- **`near.ts`** works out which z12 tile the phone is in, the tiles around it, the candidates, the
  site to ask about, and the places for Find it.
- **The test page `/capture`** takes `?work=<record id>` and `&know=1`. Find it uses it.

### Find it (`FindIt.tsx`)

- **A full-screen dialog**, loaded on demand from the live map's chip (the chip used to open the
  union's sheet).
- **The places come from the phone.** It lists the union the phone is in, then up to two neighbours
  within 3 km with `nx > 0`, picked from the place tiles the phone holds (`LiveFollow.findItContext()`,
  new).
- **Each work** gets "আমি জায়গাটা চিনি" and "ছবি দিন". Both open `/capture?work=…`.

### Read routes (never a position)

- `GET /api/near/12/<x>/<y>`: works with a pin or line in a z12 tile, with their sites' shapes and
  keys, approved citizen pins included.
- `GET /api/findit?places=<1-4 ids>`: works now going on with no pin or line, not purchases, open
  tenders first.
- `GET /api/capture/work?id=`: one chosen work and its sites.

The data is in `src/lib/data/capture.ts`.

### Build side (not wired: the integration does it)

- **`etl/build/hooks/site_place_key.sql`**: `etl.site_place_key(…)`, the same key rule in SQL.
- **`etl/build/hooks/site_confirm.sql`**: `etl.apply_site_confirm()`.
- **`etl/build/hooks/site_confirm_test.sql`**: the test, run in a transaction that is rolled back.

These files have no `NN_` prefix, so `build.sh` does not run them.

### Words

- **A new namespace, `capture`** (bn and en). The home route sends it next to `live`: 1.7 KB gzip in
  Bangla, in the HTML.
- **Additions** to `contrib` (`kind.confirm`, `confirm.*`, two errors, `media.pinHere`), `admin`
  (`item.confirm.*`, `item.photoYes`, `item.pinHere`, `nav.sites`, `sites.*`) and `loc` (`how.confirmed`,
  `how.review`, `how.hidden`, `ask.link`, `basis.confirmedBy`).

## How pub reads app at build (read-only), and the hook for 36_locate.sql

The nightly build runs in the same database. `etl.apply_site_confirm()` only `select`s from:
- `app.loc_gate` (`citizen_confirm`);
- `app.site_vote`, joined to `pub_next.record` by `record_id` to group answers per work.

It writes nothing in `app`. It changes only `bld.record_place`, before step 40:

| Outcome | What happens to the row |
|---|---|
| Gate closed | Only `bld.site_confirm` (the tally per work and key) is written; no row changes. |
| Confirmed | The row keeps everything and gains `how.confirm = {state:'confirmed', yes:n}`. The tiles' `bs` and the page's basis become `confirmed`. |
| Disputed | The row becomes P6 with `evidence = 'site_disputed'`, `method = 'citizen_confirm'`, no geometry and no place. `how.confirm` keeps `was`, `was_precision` and `was_method`. Step 40 drops a P6 row when the work has any other place, so the work falls back to its other places. |
| Review / open | Unchanged. |

**For the integration**, add at the end of `etl/build/36_locate.sql`:

```sql
\ir hooks/site_place_key.sql
\ir hooks/site_confirm.sql
select * from etl.apply_site_confirm();
```

Approved citizen pins (`app.citizen_place`) are not in `bld.record_place`. The page applies the
outcome to them live, and the tiles still do not draw them, as before.

## How to run and test

```
pnpm typecheck && pnpm lint && pnpm test            # 92 files, 984 tests
# int (settings loaded, DESHMAP_ORIGIN unset): migrates deshmap_test with 142, reads pub
pnpm test:int src/lib/contrib src/lib/data/capture.int.test.ts src/lib/data
```

**e2e.** The dev server must write to a database that has migration 142. Until the integration
applies it to `deshmap`, I used a scratch database, `deshmap_x4`:
- its `app` is migrated by this branch;
- its `pub` is read from `deshmap` through `postgres_fdw`;
- the smaller `pub` tables and `work` are copied in, so tiles and pages are fast;
- `record` stays foreign.

```
scripts/x4-scratch-db.sh create          # about 10 s
DATABASE_URL=<settings' URL with the db name deshmap_x4> pnpm db:migrate
scripts/x4-scratch-db.sh localize        # about 3.5 min (work is 2.6 GB)
DATABASE_URL=<…/deshmap_x4>, DESHMAP_ORIGIN and DESHMAP_PREVIEW_KEY unset:
E2E_PORT=3258 pnpm exec playwright test e2e/capture.spec.ts --project=phone --workers=1
docker cp etl/build/hooks/. deshmap-pg:/tmp/x4hooks/ && docker exec deshmap-pg psql -X -q -U deshmap -d deshmap_x4 -f /tmp/x4hooks/site_confirm_test.sql
scripts/x4-scratch-db.sh drop
```

**The confirmed-badge e2e opens the gate `citizen_confirm`.** It therefore runs only when
`current_database()` is not `deshmap`, and it puts the gate back as it found it. After the
integration migrates `deshmap`, the Find it and Pin it here tests run there as the other contribution
specs do. I dropped the scratch database at the end.

## Measured (11 Dec 2026)

**Unit and integration tests:**
- **Unit:** 984 pass. The new tests are `confirm.test.ts` (18), `near.test.ts` (5) and `how.test.ts`
  (one new test and five new checks).
- **Int, `confirm.int.test.ts`** (7 tests on `deshmap_test`):
  - an answer holds no position; the database refuses one with a position;
  - yes + yes → confirmed; one no → review; a changed answer counts once; two no → disputed;
  - the SQL tally equals the TypeScript one;
  - a taken-down answer stops counting;
  - a photo 167 m from a pin becomes a yes, keeping only the distance, and its GPS is cleared;
  - the gate is closed.
- **Key agreement:** a sample of live `pub.work_place` P1/P2 rows (`tablesample` 2%, up to 400; the test requires more than 50 rows and more than 5 typed pins) give the same key
  from `etl.site_place_key`, created as a temporary function in that session, and from `placeKey`.
- **`capture.int.test.ts`:** 4 tests on the live `pub`.
- **`src/lib/data`:** all 44 int tests pass against `deshmap`, which has no 142 yet (the fallback).

**Build hook test** on the scratch database: `site_confirm_test: ok`. It checks:
- the keys;
- gate closed: nothing changes;
- gate open: confirmed, disputed (P6, the area row kept) and review unchanged.

**e2e (phone 360×740, dev server on 3258, scratch database), `e2e/capture.spec.ts`: 3/3 pass**
(16 s, 10 s, 26 s):
1. **Find it.**
   - A faked position in Tetuljhora; the live map's chip opens the list with UN-3369 first.
   - `C-2721867` is in the list.
   - One `/api/findit?places=UN-3369…` request.
   - **No request URL or body carries the position.**
   - "আমি জায়গাটা চিনি" leads to `/capture` with the switch off.
2. **Pin it here.**
   - Off and disabled at first.
   - Sent off: one `photos` item and no position in any request.
   - Turned on: the dot is drawn, and exactly one POST carries a position: the `pin`, with
     `accuracy_m = 12`.
3. **Is this the site?**
   - Person A answers yes on the contribute page. The POST body is exactly
     `{kind:'confirm', recordId:'C-410849', placeKey:'typed:90281600:23766757', answer:'yes'}`.
   - Person B sends through the capture flow a photo whose EXIF lies 40 m from the pin, without
     answering.
   - The moderator's queue shows the answer card and "প্রায় ৪০ মিটার… একটি “হ্যাঁ”".
   - Both are approved.
   - The work page then says "সঠিক স্থান · ২ জন নিশ্চিত করেছেন", and in English "Exact place ·
     confirmed by 2 visitors".

**Regression e2e** (phone, the same server, my changes in place):
- contrib-journeys, admin-moderation, work-page and contrib-screens: 24 passed;
- live-map and capture: 24 passed.

**Screenshots I looked at** (`e2e/screenshots/x4-*.png`, not committed):
- findit, findit-know;
- pinhere-off, pinhere-on;
- confirm-ask;
- admin-confirm, admin-photo-yes;
- confirmed.

Two fixes came from looking at them:
- "প্রায় ০ মিটার" showed when there was no position. It now has its own wording.
- A line was repeated in the Find it entry. It is replaced by the "you know the place" line.

## Deviations (docs updated)

- **Pin key.** It is `typed:<lng e6>:<lat e6>`, not `typed:<record_id>:<seq>`, because `seq` is not
  stable across builds (LOCATE).
- **No `site_confirmed` evidence.** A confirmed row keeps its own evidence, and confirmation lives in
  `how.confirm`, so "how we know" stays true. `BASIS_BY_EVIDENCE` still maps `site_confirmed`, which is
  harmless.
- **Disputed rows** become P6 `site_disputed` with no place, not "its area". The area a pin implied is
  as doubtful as the pin; the work's other rows give its area.
- **The photo is uploaded only on "পাঠান"**, as DESIGN says ("nothing is sent until Send"). The
  contribute page still uploads on choosing.
- **"Pin it here" shows an SVG drawn on the phone, not a basemap**, so no tile request reveals the
  position before sending.
- **A person** is their account, else their device. LOCATE said "different accounts"; requiring an
  account would stop most visitors, and moderators see each device's history.
- **Lines get no photo yes.** 300 m from a long road says nothing about the stretch.
- **Find it lists the union plus up to two neighbours** within 3 km, picked on the phone. DESIGN said
  the union's feed. Each work has two actions ("I know where this is" as the primary one, and "Add a
  photo"). The brief's "Is this the site?" does not apply to works with no site; it is asked in the
  capture flow and the contribute page.
- **A new i18n namespace, `capture`.** I edited `messages/index.ts` and `types.ts` once (ARCHITECTURE
  "i18n").
- **The queue's photo-yes note** uses the work's pins as they are at review time.

## What is left, and how it hooks into the other tracks

**Integration:**
- **(a)** Apply 142 to `deshmap`. On `main` it is a number below 150/200/300, already applied there;
  the migrator applies any file not yet recorded, so order does not matter. Renumber if `main` took
  142.
- **(b)** Wire the hook into `36_locate.sql` (above).
- **(c)** Then run `e2e/capture.spec.ts` on the phone. The third test skips on `deshmap` by design.

**Shared files I changed:**
- `getWork` (`works.ts`);
- `how.ts`;
- `LiveLayer.tsx`: the chip now opens Find it;
- `follow.ts`: `findItContext`;
- `HowWeKnow.tsx`: its `work` prop now also needs `recordId`, `sitesHidden` and `sitesGateOpen`. X3's
  story passes a `WorkFull`, so this should type-check; check it.
- `ContributeForms`, `ContributeEntry`, `QueueItemCard`, `AdminFrame`;
- `src/app/page.tsx` (namespaces), the moderate and contrib routes.

**X2 (camera, `x-phone`):** the shutter calls

```tsx
const { CaptureFlow } = await import('@/components/capture/CaptureFlow');
<CaptureFlow photo={blob} fix={{ lng, lat, accuracy }} near={nearWorks} onClose={backToCamera} />
```

- Every prop is optional.
- `near` is `NearWork[]` from `/api/near/12/x/y`, which X2 may also use for its cards (headline,
  stage, sites).
- Wrap it in `<ClientMessages namespaces={['contrib', 'capture']}>`, or have the pane's server parent
  send them.
- X2's own "Is this the site?" on a card within 25 m can use `SiteConfirm` and the `confirm` POST
  directly.

**Owner:**
- **What opens the gate `citizen_confirm`.** For example, a moderator audit of the first 50 confirmed
  sites recorded with `etl/build/loc_gate_eval.sh citizen_confirm …`. Until it is open, answers are
  kept and moderated, but nothing is confirmed or hidden on the site.
- **Whether a person should need an account to count.**

**Not done:**
- the small check on the confirmed pin's ring in the map style (with L2's dotted ring);
- disputed sites are not yet removed from `/api/near` before the nightly build;
- the progress line counts approved citizen pins only;
- **the map-route JS budget was not re-measured with a production build.** The Find it dialog is
  lazy inside the on-demand live chunk, and the first load changed only by the `capture` words in the
  HTML. Run `E2E_PROD=1 … map-budget.spec.ts` at integration;
- no real-phone check.

---

## Fixes after the independent check (11 Dec)

Same branch `x-capture`, same migration 142 (edited in place: it is on no shared database yet;
`deshmap_test` got the changed function and view applied by hand). Per finding:

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | major: one person counted twice (same device, once without signing in, once signed in) | `app.site_person(identity, account)`: a device and every account it has signed in with are one person, followed transitively through contributions and `app.session.identity_id`; label = smallest node, an account first. `app.site_vote.person` uses it, so `site_tally`, `tallyVotes` (fed from the view), `/admin/sites` and the build hook all count the linked person once | `confirm.int.test.ts` "one device and the accounts signed in on it are one person": anon yes + signed-in yes on one device = 1 yes (was 2); two "no" that way = review, not disputed; a second phone linked to the account only by a sign-in session is still the same person; a different person makes it confirmed |
| 2 | major: near-tile requests narrowed the position to a 600 m band or box | `tilesAround` always returns the 3×3 block around the phone's own z12 tile; `nearWorks` fetches all nine. Route comment says callers must do this | `near.test.ts`: 2,005 points across tile 3076/1768 (corners and edges included) all give the identical nine tiles; everything within 300 m of a corner point is covered |
| 3 | major: "your position stays on this phone" beside a photo uploaded with its EXIF GPS | Option (b). `src/lib/contrib/photo-place.ts` reads the JPEG's EXIF on the phone; when it has GPS a switch "ছবিতে লেখা স্থানও পাঠান" (off) appears under the photo. Off: the photo is drawn again on a canvas (no tags at all) before upload. PNG/WebP are always drawn again. On: sent as before, and the foot line says only moderators see it. `pinHere.off` now says "the phone's current position is not sent" | `photo-place.test.ts` (3); e2e "A photo that carries its place": geotagged JPEG, switch off: the uploaded bytes have no GPS and `app.media.gps_lat` is null; on: GPS in the upload and in `app.media`; no switch for a photo without a place. The confirm e2e now turns the switch on for B's photo-yes |
| 4 | minor: "saw the site themselves" | `loc.how.confirmed` now: "{n} জন দর্শক জানিয়েছেন যে এটাই কাজের জায়গা: “এটাই কি জায়গাটি?” প্রশ্নের উত্তরে, বা পিনের ৩০০ মিটারের মধ্যে তোলা ছবি দিয়ে; মডারেটর প্রতিটি দেখেছেন।" (en to match) | wording only |
| 5 | minor: admin note said disputed work "is shown in its area" | `admin.sites.note` now says the work keeps only its other places, or is shown as not placed | wording only |
| 6 | minor: "LGED road" for every road code | `contrib.confirm.site.road`: "রাস্তা {code}-এর রেখা" / "the line of road {code}" | wording only |
| 7 | minor: X2 contract | CaptureFlow's header comment and this note: remount per shot (`key={shotId}`); a shutter still has no EXIF place, so it never makes a photo-yes (the answer does) | doc |
| 8 | minor: a citizen pin's author could be one of its two yeses | `app.site_vote` leaves out votes on `citizen:<id>` by the pin's author (as `site_person`) | `confirm.int.test.ts` "the author of a citizen pin does not count for that pin" |
| 9 | minor: radio group without arrow keys, question labelled twice | `SiteConfirm`: roving tabindex, ←/→/↑/↓ move and choose; the visible question labels the radiogroup (no fieldset legend, no aria-hidden copy) | confirm e2e: ArrowRight/ArrowLeft change the choice and focus; `getByRole('radiogroup', { name: 'এটাই কি জায়গাটি?' })` |

**For X2 (camera):** do not fetch `/api/near/12/x/y` for the phone's tile alone or for "the
neighbours it is close to": call `nearWorks([lng, lat])` from `src/components/capture/near.ts` (the
3×3 block), or fetch the same nine tiles. Give `CaptureFlow` a `key` per shot.

**Integration:** unchanged — apply 142 to `deshmap` (the file as it is now), add the three hook
lines to `36_locate.sql`. `deshmap_test` already has the new `app.site_person` and view.

**Deviation:** with the switch off, the redrawn photo also loses its EXIF capture time (the queue
card shows `admin.item.photoNoDate` for it). A capture-flow photo is taken now, so little is lost; keeping the time
alone would need writing EXIF on the phone.

**Checks after the fixes (11 Dec):** typecheck and lint clean; unit 988 pass (93 files);
`confirm.int.test.ts` 9 pass on `deshmap_test`; build-hook SQL test ok; `e2e/capture.spec.ts` on
the phone project, one worker, against a fresh `deshmap_x4` (`scripts/x4-scratch-db.sh create`,
migrate, `localize`): 4/4 pass (Find it, Pin it here, the new photo-place test, the confirm flow with
the keyboard check); regression `contrib-journeys`, `contrib-screens`, `work-page` on phone: 22 pass.
Screenshots looked at: `x4-photo-place-off.png` (switch off, its note, foot line "আপনার অবস্থান এই
ফোনেই থাকে"), `x4-confirmed.png` (the new "how we know" line), `x4-confirm-ask.png`. Playwright
cannot see an XHR Blob body in Chromium, so the e2e reads what the upload carried from
`app.media.gps_lat`, which the server fills from the bytes it received. `deshmap_x4` dropped
afterwards; no server left running; `deshmap` untouched.
