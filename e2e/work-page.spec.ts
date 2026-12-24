import postgres from 'postgres';
import { expect, fullPageScreenshot, OWN_PAGE, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// The work page (docs/SPEC.md §3) on real data from `pub`. Record ids are e-GP's own and stable:
// C-520801 is a classroom built in Kapasia (plan P-164451, a tender T-449328 cancelled, the
// contract from a re-tender, finished late); other works are found through the feed so the tests
// survive a rebuild.

const WORK = 'C-520801';
const PLAN = 'P-164451';
const TENDER = 'T-449328';
const BANGLA = /[ঀ-৿]/;
// The data writes য় as one code point or as two (docs/handoff foundation report); match either.
const KAPASIA = /কাপাসি(?:য়|য়)া/;

test.describe('work page', () => {
  // Review round 7: "The contract was terminated" cited the contract, which has no status; the
  // tender's notice says it.
  test('a terminated contract cites the notice that says so', async ({ page }) => {
    await page.goto('/w/C-201008?lang=en');
    const status = page.locator('[data-step=status]');
    await expect(status).toContainText('The contract was terminated');
    await expect(status).toContainText('T-1045230');
    await expect(status).not.toContainText('C-201008');
  });

  // Review round 8: development projects were placed "somewhere in" the one district printed for
  // them (the Hill Tracts in Chattogram District, a Tk 1,563 crore Elenga-Rangpur highway only in
  // Rangpur, typed "Market or ghat"); the office was in Bangla on the English page.
  test('a development project stands in the places its title names, said as that', async ({ page }) => {
    await page.goto('/w/G-be2353f8-0871-4c44-8931-69cd2418d52d?lang=en');
    const map = page.getByTestId('minimap');
    await expect(map).toHaveAttribute('data-precision', '5');
    await expect(map.locator('[data-area]')).toHaveCount(3);
    const caption = map.getByText(/From the project.s title/);
    await expect(caption).toContainText(/the work is in these 3 districts/);
    for (const d of ['Rangamati', 'Khagrachhari', 'Bandarban']) await expect(caption).toContainText(d);
    await expect(caption).not.toContainText('Chattogram District');
    await expect(caption).not.toContainText(/somewhere in/i);
    await expect(page.getByTestId('work-office-link')).not.toContainText(/[ঀ-৿]/);

    await page.goto('/w/G-f678e8f1-4727-47af-b43c-db1299d73f0d?lang=en');
    await expect(page.locator('h1')).toContainText(/^Road work in /);
    await expect(page.getByTestId('minimap')).toContainText('Tangail');
    await expect(page.getByTestId('minimap')).toContainText('Rangpur');
  });

  test('tells the whole story: headline, value, where, the steps, everything published, the records', async ({ page }) => {
    const response = await page.goto(`/w/${WORK}`);
    expect(response?.status()).toBe(200);
    const work = page.getByTestId('work-page');
    await expect(work).toHaveAttribute('data-record-id', WORK);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(KAPASIA);
    await expect(work.locator('[lang=en]').first()).toContainText('Construction of Additional Classroom');
    await expect(page.getByTestId('estimate-compare')).toContainText('কম');

    // The story, in order; the contract came from a re-tender whose notice was not collected.
    const steps = page.getByTestId('story').locator('[data-step]');
    await expect(steps).toHaveCount(5);
    expect(await steps.evaluateAll((els) => els.map((el) => el.getAttribute('data-step')))).toEqual(['plan', 'tender', 'award', 'contract', 'status']);
    expect(await steps.evaluateAll((els) => els.map((el) => el.getAttribute('data-state')))).toEqual(['done', 'done', 'done', 'done', 'done']);
    await expect(page.locator('[data-step=status]')).toHaveAttribute('data-stage', 'completed');
    await expect(page.locator('[data-step=tender]')).toContainText('বাতিল');

    // Where: somewhere in Kapasia upazila, drawn as a shaded place, never a pin.
    const map = page.getByTestId('minimap');
    await expect(map).toHaveAttribute('data-precision', '4');
    await expect(map.locator('[data-area]')).toHaveCount(1);
    await expect(map.locator('[data-pin], [data-line]')).toHaveCount(0);
    await expect(map).toContainText('উপজেলার কোথাও');

    // Everything published, each fact with its record.
    const fields = page.getByTestId('published-fields');
    for (const group of ['buyer', 'money', 'tender', 'firm', 'place']) await expect(fields.locator(`[data-group=${group}]`)).toBeVisible();
    await expect(fields.locator('[data-field=method]')).toContainText('উন্মুক্ত টেন্ডার');
    await expect(fields.locator('[data-field=security]')).toContainText('৳');

    // The official records, each opening its official page in a new tab.
    for (const id of [WORK, PLAN, TENDER]) {
      const row = page.locator(`#records li[data-record="${id}"]`);
      await expect(row).toBeVisible();
      await expect(row.locator('a[target=_blank]')).toHaveAttribute('href', /^https:\/\/www\.eprocure\.gov\.bd\//);
    }
    await page.locator(`#records li[data-record="${WORK}"] summary`).click();
    await expect(page.locator(`#records li[data-record="${WORK}"] dl`)).toContainText('ঠিকাদারের ঠিকানা');
    // Review round 3: the field names were DeshMap's column names in English ("Procurement nature").
    const labels = await page.locator(`#records li[data-record="${WORK}"] dl dt`).allTextContents();
    expect(labels.filter((l) => /^[A-Za-z]/.test(l.trim()))).toEqual([]);
    await expect(page.getByTestId('correction-entry').getByRole('link')).toHaveAttribute('href', `/corrections?record=${WORK}`);
  });

  test('a member’s id goes to the work’s own address and marks the record it came by', async ({ page }) => {
    await page.goto(`/w/${PLAN}`);
    await expect(page).toHaveURL(new RegExp(`/w/${WORK}\\?from=${PLAN}$`));
    await expect(page.locator(`#records li[data-record="${PLAN}"]`)).toContainText('এসেছেন');
    // Any spelling of the anchor's own id settles on one address.
    await page.goto(`/w/${WORK.toLowerCase()}`);
    await expect(page).toHaveURL(new RegExp(`/w/${WORK}$`));
  });

  // Review round 5: C-2699433's title names Mokamtala union, its coordinates fall in Deuli. The
  // pin stays, the headline names the upazila, and the page says both.
  test('a pin in another union than its title names is headlined by its upazila, and says so', async ({ page }) => {
    await page.goto('/w/C-2699433?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Shibganj upazila/i);
    await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Deuli');
    await expect(page.getByTestId('minimap')).toHaveAttribute('data-precision', '1');
    await expect(page.getByTestId('minimap-named')).toContainText(/Mokamtala/i);
    await expect(page.getByTestId('minimap-named')).toContainText(/Deuli/i);
    // A road named after a sub-station is a road (T-1385724, open until 29 December 2026; C-850769 after it)
    for (const id of ['C-850769', 'C-438782']) {
      await page.goto(`/w/${id}?lang=en`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Road work');
    }
  });

  // Round 2, the location engine (docs/LOCATE.md): coordinates typed in a title the warehouse did
  // not read ("Latitude:24.869478" with the union named before it) are a pin, and the page says how
  // DeshMap knows; a purchase says it has no building site and who bought it, in both languages.
  test('says how DeshMap knows where, and that a purchase has no building site', async ({ page }) => {
    await page.goto('/w/C-288545?lang=en');
    await expect(page.getByTestId('minimap')).toHaveAttribute('data-precision', '1');
    const how = page.getByTestId('how-lines');
    await expect(how).toContainText('How we know where');
    await expect(how).toContainText('The work’s title gives the coordinates (latitude and longitude); DeshMap read them and put the pin there.');
    await expect(how).not.toContainText(/\d{2}\.\d{4}/);
    await expect(page.getByTestId('how-purchase')).toHaveCount(0);

    await page.goto('/w/C-2697261?lang=en');
    const bought = page.getByTestId('how-purchase');
    await expect(bought).toContainText('This is a purchase; it has no building site.');
    await expect(bought).toContainText(/Bought by .+/);
    await expect(page.getByTestId('minimap').locator('[data-pin], [data-line]')).toHaveCount(0);
    await page.goto('/w/C-2697261?lang=bn');
    await expect(page.getByTestId('how-purchase')).toContainText('এটি একটি কেনাকাটা; এর কোনো নির্মাণস্থল নেই।');
    await expect(page.getByTestId('how-purchase')).toContainText(/যে অফিস কিনেছে: .+/);
  });

  // Independent check of L1 (10 Dec 2026): a road whose line in LGED's map is another road is not
  // drawn and the page says so; a project building a silo is not "a purchase"; coordinates broken
  // inside their decimals are not a pin.
  test('does not draw a road LGED maps under another name, nor call construction a purchase', async ({ page }) => {
    await page.goto('/w/P-277703?lang=en');
    await expect(page.getByTestId('minimap').locator('[data-line]')).toHaveCount(0);
    await expect(page.getByTestId('how-lines')).toContainText(
      'but LGED’s road map gives that number to a road with another name, so no line is drawn.',
    );
    await page.goto('/w/G-db306671-d41c-4ef9-b554-ceeb854f2396?lang=bn');
    await expect(page.getByTestId('how-purchase')).toHaveCount(0);
    await page.goto('/w/C-298132?lang=en');
    await expect(page.getByTestId('minimap')).not.toHaveAttribute('data-precision', '1');
  });

  // Second independent check of L1 (10 Dec 2026): typed coordinates far from the one union or
  // upazila the text names are not a pin, across a district line too; a purchase's small map does
  // not say "Place not known" above "it has no building site".
  test('does not pin coordinates far from the place the text names, and a purchase has no site on its map', async ({ page }) => {
    await page.goto('/w/C-645593?lang=en');
    await expect(page.getByTestId('minimap')).not.toHaveAttribute('data-precision', '1');
    // ("under roughanathpur union … Harinakundu Upazila": since the check of the stage-1 fixes the
    // loose reading of union names finds Raghunathpur, and the union's test comes first)
    await expect(page.getByTestId('how-lines')).toContainText(/they lie more than 2 km outside the (upazila|union) the record names/);
    await page.goto('/w/C-729351?lang=en');
    await expect(page.getByTestId('minimap')).not.toHaveAttribute('data-precision', '1');
    await expect(page.getByTestId('how-lines')).toContainText('they lie more than 2 km outside the union the record names');

    await page.goto('/w/C-908901?lang=en');
    const map = page.getByTestId('minimap');
    await expect(page.getByTestId('how-purchase')).toContainText('This is a purchase; it has no building site.');
    await expect(map).not.toContainText('Place not known');
    await expect(map).not.toContainText('could not tell');
    await expect(map).not.toContainText('exact site is not published');
    await page.goto('/w/C-908901?lang=bn');
    await expect(page.getByTestId('minimap')).not.toContainText('স্থান জানা নেই');
    await expect(page.getByTestId('minimap')).not.toContainText('বুঝতে পারেনি');
    // Third check of L1: a purchase listed under an area carries no "somewhere in this district" badge.
    await page.goto('/w/C-2710813?lang=bn');
    await expect(page.getByTestId('minimap-purchase-badge')).toHaveText('কেনাকাটা, এলাকার তালিকায়');
    await expect(page.getByTestId('minimap')).not.toContainText('এই জেলার কোথাও');
    await page.goto('/w/C-2710813?lang=en');
    await expect(page.getByTestId('minimap-purchase-badge')).toHaveText('A purchase, listed by area');
    await expect(page.getByTestId('minimap')).not.toContainText('Somewhere in this district');
    // Check of the stage-1 fixes: "Anahola Union" (Anehola, a spelling no reading knew) was pinned
    // 14 km away in Sandhanpur as the exact place; "Union: Dauki, Upazila: …" 11.6 km away
    for (const id of ['C-637401', 'C-414360']) {
      await page.goto(`/w/${id}?lang=en`);
      await expect(page.getByTestId('minimap'), id).not.toHaveAttribute('data-precision', '1');
      await expect(page.getByTestId('how-lines'), id).toContainText('they lie more than 2 km outside the union the record names');
    }
    // Second check of the stage-1 fixes: "Under Shakhipur Pouroshava" pinned 16.6 km away in
    // Basail; a plan whose contract's identical pin was refused was still drawn as exact
    await page.goto('/w/C-363614?lang=en');
    await expect(page.getByTestId('minimap')).not.toHaveAttribute('data-precision', '1');
    await expect(page.getByTestId('how-lines')).toContainText('they lie more than 2 km outside the pourashava (town) the record names');
    await page.goto('/w/P-138633?lang=bn');
    await expect(page.getByTestId('minimap')).not.toHaveAttribute('data-precision', '1');
    await expect(page.getByTestId('minimap')).not.toContainText('সঠিক স্থান');
  });

  test('draws precision honestly: a pin only for an exact place, a line only for a road, nothing for an unknown place', async ({ page }) => {
    test.slow();
    // Works of every precision near Kapasia and its district, from the feed.
    const ids = new Set<string>();
    for (const section of ['finished_recently', 'under_way', 'also_district']) {
      const res = await page.request.get(`/api/feed?place=U-166&section=${section}&limit=6`, { headers: OWN_PAGE });
      if (res.ok()) for (const item of (await res.json()).items as { recordId: string }[]) ids.add(item.recordId);
    }
    expect(ids.size).toBeGreaterThan(3);
    const seen = new Set<string>();
    for (const id of [...ids].slice(0, 10)) {
      await page.goto(`/w/${id}`);
      const map = page.getByTestId('minimap');
      const precision = Number(await map.getAttribute('data-precision'));
      seen.add(String(precision));
      const pins = await map.locator('[data-pin]').count();
      const lines = await map.locator('[data-line]').count();
      const areas = await map.locator('[data-area]').count();
      if (precision === 1) expect(pins, id).toBeGreaterThan(0);
      else expect(pins, id).toBe(0);
      if (precision === 2) expect(lines, id).toBeGreaterThan(0);
      else expect(lines, id).toBe(0);
      if (precision >= 3 && precision <= 5) expect(areas, id).toBeGreaterThan(0);
      if (precision === 6) await expect(map.locator('svg')).toHaveCount(0);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  // Card K1 (23 Dec 2026): a road found by its name in the title (method 9) is drawn as a lighter line,
  // with a badge and a "how we know" sentence that give the ends and the road. Found in pub, so the
  // test skips until a build with the step has been swapped in.
  test('a road the title names is drawn lighter, and the page says how it was found', async ({ page }, info) => {
    let found: string | null = null;
    if (process.env.DATABASE_URL) {
      const db = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
      try {
        const [r] = await db<{ rid: string }[]>`
          select w.anchor_record_id as rid from pub.work_place wp join pub.work w using (work_id)
           where wp.method = 'road_named' and wp.seq = 1 and w.stage is distinct from 'cancelled'
           order by w.work_id limit 1`;
        found = r?.rid ?? null;
      } catch {
        found = null;
      } finally {
        await db.end();
      }
    }
    test.skip(!found, 'no road_named line in pub yet');
    const lang = info.project.name === 'phone' ? 'bn' : 'en';
    await page.goto(`/w/${found!}?lang=${lang}`);
    const map = page.getByTestId('minimap');
    await expect(map).toHaveAttribute('data-precision', '2');
    await expect(map.locator('[data-line][data-basis=named]').first()).toBeAttached();
    await expect(map.getByTestId('minimap-basis')).toHaveText(
      lang === 'bn' ? 'এই রাস্তায় — শিরোনামে রাস্তার নাম মিলিয়ে' : 'On this road — matched by the road’s name in the title',
    );
    await expect(page.getByTestId('how-lines').first()).toContainText(lang === 'bn' ? 'এদের মধ্যের রাস্তা' : 'LGED’s road between them is');
  });

  test('indicators state the fact, the rule, the disclaimer and the source, and invite a reply', async ({ page }) => {
    // A work with indicators, found by its tender being a single-bid one is not searchable, so it
    // is looked for among recent works of a busy place.
    let found: string | null = null;
    for (const place of ['U-166', 'D-26', 'D-10']) {
      for (const section of ['under_way', 'overdue', 'finished_recently']) {
        const res = await page.request.get(`/api/feed?place=${place}&section=${section}&limit=20`, { headers: OWN_PAGE });
        if (!res.ok()) continue;
        for (const item of (await res.json()).items as { recordId: string }[]) {
          await page.goto(`/w/${item.recordId}`);
          if (await page.getByTestId('indicator-list').count()) {
            found = item.recordId;
            break;
          }
        }
        if (found) break;
      }
      if (found) break;
    }
    test.skip(!found, 'no work with an indicator in these feeds');
    const note = page.getByTestId('indicator-list').locator('[data-indicator]').first();
    await expect(note.locator('h3')).not.toBeEmpty();
    await expect(note.locator('p').first()).not.toBeEmpty();
    await note.locator('summary').click();
    await expect(note).toContainText('কোনো অনিয়মের প্রমাণ নয়');
    const reply = note.getByTestId('indicator-reply');
    await expect(reply).toHaveAttribute('href', /^\/corrections\?record=[TCPLG]-[^&]+&indicator=(single_bidder|overdue|far_from_estimate|dominant_firm)$/);
  });

  test('has Open Graph tags with its share card', async ({ page }) => {
    await page.goto(`/w/${WORK}`);
    const title = await page.getByRole('heading', { level: 1 }).textContent();
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', title!);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', new RegExp(`/api/card/work/${WORK}$`));
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', new RegExp(`${KAPASIA.source} উপজেলা · ৳ .+ · কাজ শেষ`));
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(`/w/${WORK}$`));
  });

  test('is fully in English when English is chosen, and in Bangla by default', async ({ page }) => {
    await page.goto(`/w/${WORK}?lang=en`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Kapasia');
    // Every word on the page — headings, the story, the fields, the records — is English for this work.
    const text = (await page.getByTestId('work-page').innerText()).replace(/\s+/g, ' ');
    expect(text.match(BANGLA), `Bangla left in: ${text.slice(Math.max(0, text.search(BANGLA) - 60), text.search(BANGLA) + 60)}`).toBeNull();
    await expect(page.getByRole('heading', { name: 'From plan to finish' })).toBeVisible();
    await page.goto(`/w/${WORK}?lang=bn`);
    await expect(page.getByRole('heading', { name: 'পরিকল্পনা থেকে শেষ পর্যন্ত' })).toBeVisible();
  });

  test('fits a 360 px phone without sideways scrolling', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
    for (const id of [WORK, 'C-904320', 'G-12cd1229-59b8-4821-9d27-75d3daab0a94']) {
      await page.goto(`/w/${id}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, id).toBeLessThanOrEqual(0);
    }
  });

  test('read aloud appears only with a voice for the language, and reads the summary', async ({ page }) => {
    await page.goto(`/w/${WORK}`);
    // Headless Chromium has no voices: the button stays away rather than reading Bangla badly.
    await expect(page.getByTestId('read-aloud')).toHaveCount(0);
    await page.addInitScript(() => {
      const spoken: string[] = [];
      (window as unknown as { __spoken: string[] }).__spoken = spoken;
      const voice = { lang: 'bn-BD', name: 'Bangla', default: true, localService: true, voiceURI: 'bn' };
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          getVoices: () => [voice],
          speak: (u: { text: string }) => spoken.push(u.text),
          cancel: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
        },
      });
      (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
        voice: unknown = null;
        lang = '';
        rate = 1;
        onend: unknown = null;
        onerror: unknown = null;
        constructor(public text: string) {}
      };
    });
    await page.reload();
    const button = page.getByTestId('read-aloud');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    // The reading is sent in pieces of at most 180 letters (src/lib/offline/speech.ts speechChunks).
    const spoken = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
    expect(spoken.join(' ')).toMatch(KAPASIA);
  });
});

test.describe('screenshots', () => {
  test('work pages, both languages and themes', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const lang of ['bn', 'en'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`/w/${WORK}?lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SCREENSHOTS}/work-page-${lang}-${scheme}-${device}${PRODUCTION ? '-prod' : ''}.png` });
        if (scheme === 'light') await fullPageScreenshot(page, `${SCREENSHOTS}/work-page-full-${lang}-${device}.png`);
        await page.getByTestId('minimap').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENSHOTS}/work-map-${lang}-${scheme}-${device}.png` });
        await page.getByTestId('story').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENSHOTS}/work-story-${lang}-${scheme}-${device}.png` });
      }
    }
  });
});
