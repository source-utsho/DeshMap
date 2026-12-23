import type { Page } from '@playwright/test';
import { expect, mapIdle, mapReady, SCREENSHOTS, test } from './fixtures';

// The map route's journeys (docs/SPEC.md §1–2): the country shaded by its works now, a place chosen
// by a tap, a work by its pin, filters in the address. The feed and the map must say the same.

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
/** "৪,৫৯৭টি কাজ" → 4597 (the first number in the text). */
function numberIn(text: string): number {
  const ascii = text.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).replace(/,/g, '');
  const m = /\d+(\.\d+)?/.exec(ascii);
  return m ? Number(m[0]) : Number.NaN;
}

const nfc = (s: string | null) => (s ?? '').normalize('NFC');

/** Moves the camera and waits until every tile of the new view is drawn. */
async function jump(page: Page, centre: [number, number], zoom: number) {
  await page.evaluate(
    ([c, z]) =>
      new Promise<void>((resolve) => {
        const map = window.__deshmap!.getMap();
        map.once('idle', () => resolve());
        map.jumpTo({ center: c as [number, number], zoom: z as number });
      }),
    [centre, zoom] as const,
  );
}

/** The words on a place's chip, wherever it is drawn (its own layer once selected). */
async function chipOf(page: Page, placeId: string): Promise<string | null> {
  return page.evaluate((id) => {
    const map = window.__deshmap!.getMap();
    const found = map.queryRenderedFeatures({ layers: ['dm-chip-selected', 'dm-chips', 'dm-chips-local'] }).find((f) => f.properties.id === id);
    return found ? String(found.properties.lw) : null;
  }, placeId);
}

/** A tap (phone) or a click (desktop) on the map at a point on the screen. */
async function press(page: Page, x: number, y: number) {
  if (test.info().project.name === 'phone') await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** Where a place's chip is on the screen, if drawn and clear of the sheet and the controls. */
async function chipPoint(page: Page, placeId: string) {
  return page.evaluate((id) => {
    const map = window.__deshmap!.getMap();
    const canvas = map.getCanvas().getBoundingClientRect();
    const f = map.queryRenderedFeatures({ layers: ['dm-chips', 'dm-chips-local', 'dm-chip-selected'] }).find((x) => x.properties.id === id);
    if (!f) return null;
    const p = map.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates);
    return { x: p.x + canvas.left, y: p.y + canvas.top };
  }, placeId);
}

/**
 * Each chip drawn on screen, where its box is centred, and the place whose shading lies under that
 * centre (a grid of probes, as a finger would find them).
 */
async function chipsOnScreen(page: Page) {
  return page.evaluate(() => {
    const map = window.__deshmap!.getMap();
    const canvas = map.getCanvas();
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const boxes = new Map<string, { x0: number; y0: number; x1: number; y1: number }>();
    for (let x = 2; x < w; x += 4) {
      for (let y = 2; y < h; y += 4) {
        for (const f of map.queryRenderedFeatures([x, y], { layers: ['dm-chips', 'dm-chips-local'] })) {
          const id = String(f.properties.id);
          const b = boxes.get(id) ?? { x0: x, y0: y, x1: x, y1: y };
          boxes.set(id, { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) });
        }
      }
    }
    // (a chip cut by the edge of the screen has no whole box to measure)
    return [...boxes].filter(([, b]) => b.x0 > 2 && b.y0 > 2 && b.x1 < w - 4 && b.y1 < h - 4).map(([id, b]) => {
      const centre: [number, number] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      const under = map.queryRenderedFeatures(centre, { layers: ['dm-place-fill', 'dm-place-nodata'] }).map((f) => String(f.properties.id));
      return { id, centre, under };
    });
  });
}

// Review round 1 (9 Dec 2026): a crowded chip moved a whole chip-width sideways and stood on the
// neighbouring place (Dhaka's number over Khulna, district numbers over India); a tap there chose
// the wrong place.
test.describe('map: every number stands on its own place', () => {
  test('at the country view and at the districts', async ({ page }) => {
    await page.goto('/');
    await mapReady(page);
    await mapIdle(page);
    const views: [number, number, number][] = [[90.35, 23.7, 0], [90.35, 23.7, 6.2]];
    for (const [lng, lat, zoom] of views) {
      if (zoom) await jump(page, [lng, lat], zoom);
      const chips = await chipsOnScreen(page);
      expect(chips.length, `chips at zoom ${zoom || 'start'}`).toBeGreaterThan(3);
      const astray = chips.filter((c) => !c.under.includes(c.id));
      expect(astray, `chips off their place at zoom ${zoom || 'start'}`).toEqual([]);
    }
  });
});

// Review round 4 (10 Dec 2026): a chip the edge of the screen cut lost its leading digits ("৬১টি কাজ"
// read "১টি কাজ"); a chip under the legend, the search pill or the layers button was cut the same way.
test.describe('map: no number is cut', () => {
  test('a chip the edge or a control would cut is not shown', async ({ page }) => {
    for (const path of ['/?place=D-20', '/?place=U-166', '/?place=DIV-3']) {
      await page.goto(path);
      await mapReady(page);
      await mapIdle(page);
      await page.waitForTimeout(1500);
      const found = await page.evaluate(() => {
        const map = window.__deshmap!.getMap();
        const canvas = map.getCanvas();
        const frame = canvas.getBoundingClientRect();
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        const overlays = [...document.querySelectorAll('.dm-float-top > *, .dm-float-bottom > *, .dm-sheet, .dm-attribution, [data-map-overlay]')]
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0)
          .map((r) => ({ x0: r.left - frame.left, y0: r.top - frame.top, x1: r.right - frame.left, y1: r.bottom - frame.top }));
        // the chips' own rendered boxes, as the finger finds them
        const boxes = new Map<string, { x0: number; y0: number; x1: number; y1: number }>();
        // (from beyond the edges: a box that runs past one has its far end there; the pill's own
        // padding beside the words, 7 px, may be cut, the words may not)
        for (let x = -12; x < w + 12; x += 3) {
          for (let y = -12; y < h + 12; y += 3) {
            for (const f of map.queryRenderedFeatures([x, y], { layers: ['dm-chips', 'dm-chips-local'] })) {
              if (f.state?.cut) continue;
              const id = String(f.properties.id);
              const b = boxes.get(id) ?? { x0: x, y0: y, x1: x, y1: y };
              boxes.set(id, { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) });
            }
          }
        }
        // A point query finds a chip within its collision box, which is the pill plus text-padding
        // (chipLayout: 10 px from zoom 6, 2 below); the pill is that box less the padding. (A chip
        // wholly beyond the edge is not seen at all.)
        const pad = map.getZoom() >= 6 ? 10 : 2;
        const shown = [...boxes]
          .map(([id, b]) => [id, { x0: b.x0 + pad, x1: b.x1 - pad, y0: b.y0 + pad, y1: b.y1 - pad }] as const)
          .filter(([, b]) => b.x1 > 0 && b.x0 < w && b.y1 > 0 && b.y0 < h);
        const cut = shown
          .filter(([, b]) => b.x0 < -6 || b.x1 > w + 6 || b.y0 < -3 || b.y1 > h + 3 || overlays.some((o) => b.x0 + 6 < o.x1 && o.x0 < b.x1 - 6 && b.y0 + 3 < o.y1 && o.y0 < b.y1 - 3))
          .map(([id, b]) => `${id} ${b.x0}-${b.x1},${b.y0}-${b.y1}`);
        return { shown: shown.length, cut };
      });
      expect(found.cut, path).toEqual([]);
      expect(found.shown, `${path}: some chips are still shown`).toBeGreaterThan(0);
    }
  });
});

test.describe('map: the country, shaded', () => {
  test('shades the tier of its zoom, keeps a legend, and the sheet’s numbers are the feed’s', async ({ page }, testInfo) => {
    await page.goto('/');
    await mapReady(page);
    await mapIdle(page);

    const legend = page.getByTestId('map-legend');
    await expect(legend).toBeVisible();
    // A phone sees the country at about 5.6 (divisions), a desktop at about 6.4 (districts).
    await expect(legend).toHaveAttribute('data-tier', testInfo.project.name === 'phone' ? 'division' : 'district');
    await expect(legend).toContainText('এখনকার কাজ');
    // Lines and dots are drawn from the union tier only, so their key is there only (review round 3).
    await expect(page.getByTestId('legend-marks')).toHaveCount(0);

    const drawn = await page.evaluate(() => {
      const map = window.__deshmap!.getMap();
      return {
        fills: map.queryRenderedFeatures({ layers: ['dm-place-fill'] }).length,
        chips: map.queryRenderedFeatures({ layers: ['dm-chips', 'dm-chips-local'] }).map((f) => String(f.properties.lw)),
      };
    });
    expect(drawn.fills).toBeGreaterThan(5);
    expect(drawn.chips.length).toBeGreaterThan(3);
    for (const chip of drawn.chips) expect(chip).toMatch(/^[০-৯.,]+( হাজার)?(টি)? কাজ$/);

    // "Works now" in the sheet, stage by stage, is what the feed's sections count.
    const summary = page.getByTestId('now-summary');
    const total = Number(await summary.getAttribute('data-n'));
    expect(total).toBeGreaterThan(1000);
    let sum = 0;
    for (const stage of ['tender_open', 'under_way', 'overdue']) {
      const n = Number(await summary.locator(`[data-stage=${stage}]`).getAttribute('data-n'));
      sum += n;
      const heading = page.locator(`section[data-section=${stage}] h2 .num`);
      expect(numberIn((await heading.textContent()) ?? ""), stage).toBe(n);
    }
    expect(sum).toBe(total);
  });
});

test.describe('map: a place chosen', () => {
  test('a tap on a place selects it: outline, its feed, and the same number on its chip and in the sheet', async ({ page }) => {
    test.slow();
    await page.goto('/');
    await mapReady(page);
    // Kapasia (U-166) at upazila zoom, centred on its chip's label point. Where chips crowd the
    // darker ones are placed first: with December's numbers Manohardi's and Shibpur's took its room
    // until zoom 9.6 (19 Dec 2026). Step closer, within the upazila tier (below zoom 10), until it is drawn.
    let point: { x: number; y: number } | null = null;
    for (const zoom of [8.4, 8.8, 9.2, 9.6]) {
      await jump(page, [90.6152, 24.1493], zoom);
      point = await chipPoint(page, 'U-166');
      if (point) break;
    }
    expect(point, 'Kapasia’s chip is drawn').not.toBeNull();
    const before = await chipOf(page, 'U-166');
    await press(page, point!.x, point!.y);
    // On a loaded machine the development server can take a while to render the place.
    await expect(page).toHaveURL(/[?&]place=U-166\b/, { timeout: 45_000 });
    await expect(page.getByTestId('shell')).toHaveAttribute('data-place', 'U-166');
    const title = page.getByTestId('place-title');
    await expect.poll(async () => nfc(await title.textContent())).toBe(nfc('কাপাসিয়া উপজেলা'));
    await expect(page.locator('[data-testid=feed][data-place="U-166"]')).toBeAttached();

    // The outline is drawn, and the chip — now the selected one — says what the sheet says.
    await mapIdle(page);
    await expect.poll(() => page.evaluate(() => window.__deshmap!.getMap().queryRenderedFeatures({ layers: ['dm-selected-line'] }).length)).toBeGreaterThan(0);
    // Symbols are placed again after every camera move (the sheet's height can re-aim the camera
    // once its content arrives): wait for the chip rather than reading it in one frame.
    await expect.poll(() => chipOf(page, 'U-166'), { timeout: 15_000 }).toBe(before);
    const chip = await chipOf(page, 'U-166');
    const sheetCount = numberIn((await page.getByTestId('place-now').textContent()) ?? '');
    expect(numberIn(chip!)).toBe(sheetCount);
    expect(Number(await page.getByTestId('now-summary').getAttribute('data-n'))).toBe(sheetCount);
  });

  test('the sheet’s trail goes up a level and the cross back to the country, keeping the map', async ({ page }) => {
    await page.goto('/?place=U-166');
    await mapReady(page);
    await page.evaluate(() => ((window as unknown as Record<string, unknown>).__firstMap = window.__deshmap));
    await page.getByRole('navigation', { name: 'এলাকার ওপরের ধাপগুলো' }).getByRole('link', { name: 'গাজীপুর' }).click();
    await expect(page).toHaveURL(/[?&]place=D-/);
    await expect.poll(async () => nfc(await page.getByTestId('place-title').textContent())).toBe(nfc('গাজীপুর জেলা'));
    await page.getByTestId('place-close').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('আপনার এলাকার কাজ দেখুন');
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__firstMap === window.__deshmap)).toBe(true);
  });

  // Review round 6: the close button goes with the place's sheet, and focus fell to <body>; it now
  // moves to the new sheet's heading, which also tells a screen reader where it is.
  test('closing a place with the keyboard hands focus to the country\'s heading', async ({ page }) => {
    await page.goto('/?place=U-166');
    await mapReady(page);
    await page.getByTestId('place-close').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/$/);
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('আপনার এলাকার কাজ দেখুন');
    await expect(heading).toBeFocused();
  });
});

test.describe('map: a work chosen by its pin', () => {
  test('a pin opens the work’s preview in the sheet (its story on a phone), and the preview leads to the work', async ({ page }, testInfo) => {
    test.slow();
    // Shibganj (Bogura) has the most current works with an exact place.
    await page.goto('/?place=U-339');
    await mapReady(page);
    await jump(page, [89.32, 25.02], 12.5);
    const point = await page.evaluate(() => {
      const map = window.__deshmap!.getMap();
      const canvas = map.getCanvas().getBoundingClientRect();
      // Clear of the floating controls and of the sheet or panel.
      const open = { top: 100, bottom: canvas.height - (window.innerWidth < 1024 ? 420 : 120), left: 40, right: canvas.width - 80 };
      // nor under the legend (from the union tier it carries the key to lines and dots too)
      const legend = document.querySelector('[data-testid=map-legend]')?.getBoundingClientRect();
      const underLegend = (x: number, y: number) => !!legend && x >= legend.left - 12 && x <= legend.right + 12 && y >= legend.top - 12 && y <= legend.bottom + 12;
      for (const f of map.queryRenderedFeatures({ layers: ['dm-pins'] })) {
        const p = map.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates);
        if (underLegend(p.x + canvas.left, p.y + canvas.top)) continue;
        if (p.y > open.top && p.y < open.bottom && p.x > open.left && p.x < open.right) return { x: p.x + canvas.left, y: p.y + canvas.top, rid: String(f.properties.rid), stage: String(f.properties.st) };
      }
      return null;
    });
    expect(point, 'a pin is on screen').not.toBeNull();

    if (testInfo.project.name === 'phone') {
      // Round 2 (X3, docs/DESIGN.md "Live map"): on a phone a pin opens the work's story over the
      // map; its "full page" leads to the work. The preview in the sheet stays on wide screens.
      await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
      await press(page, point!.x, point!.y);
      await expect(page).toHaveURL(new RegExp(`/s/${point!.rid}$`));
      const story = page.getByTestId('story-view');
      await expect(story).toBeVisible();
      await expect(story).toHaveAttribute('data-record-id', point!.rid);
      await page.screenshot({ path: `${SCREENSHOTS}/map-work-${testInfo.project.name}.png` });
      // The story walks the place's list (the stories pane's), where the work stands in it or first.
      await expect
        .poll(() => page.evaluate(() => (JSON.parse(sessionStorage.getItem('deshmap.story.queue.v1') ?? '[]') as string[]).length), { timeout: 30_000 })
        .toBeGreaterThan(1);
      const queue = await page.evaluate(() => JSON.parse(sessionStorage.getItem('deshmap.story.queue.v1') ?? '[]') as string[]);
      expect(queue).toContain(point!.rid);
      const next = queue[queue.indexOf(point!.rid) + 1];
      if (next) {
        const parts = await page.getByTestId('story-marks').locator('li').count();
        for (let i = 1; i < parts; i++) await page.getByTestId('story-next').click();
        await expect(page.getByTestId('story-next')).toContainText('পরের কাজ');
        await page.getByTestId('story-next').click();
        await expect(story).toHaveAttribute('data-record-id', next, { timeout: 30_000 });
        await page.getByTestId('story-prev').click();
        await expect(story).toHaveAttribute('data-record-id', point!.rid, { timeout: 30_000 });
      }
      await page.getByTestId('story-page').click();
      await expect(page).toHaveURL(new RegExp(`/w/${point!.rid}$`));
      return;
    }
    await press(page, point!.x, point!.y);

    await expect(page).toHaveURL(new RegExp(`[?&]work=${point!.rid}\\b`));
    const preview = page.getByTestId('work-preview');
    await expect(preview).toBeVisible();
    // A pin is drawn only for an exact place, and the card says so.
    await expect(preview.getByTestId('work-card')).toHaveAttribute('data-precision', '1');
    await expect(preview.getByTestId('work-card')).toHaveAttribute('data-stage', point!.stage);
    await expect(page.getByTestId('work-back')).toContainText('শিবগঞ্জ');
    await mapIdle(page);
    expect(await page.evaluate(() => window.__deshmap!.getMap().queryRenderedFeatures({ layers: ['dm-pins-selected'] }).length)).toBeGreaterThan(0);
    await page.screenshot({ path: `${SCREENSHOTS}/map-work-${testInfo.project.name}.png` });

    await page.getByTestId('work-open').click();
    await expect(page).toHaveURL(new RegExp(`/w/${point!.rid}$`));
  });
});

test.describe('map: filters', () => {
  test('live in the address; the map follows without being rebuilt, and so do the feed and the counts', async ({ page }) => {
    test.slow();
    await page.goto('/?place=U-166');
    await mapReady(page);
    await page.evaluate(() => ((window as unknown as Record<string, unknown>).__firstMap = window.__deshmap));

    await page.getByTestId('layers').click();
    const panel = page.getByRole('dialog', { name: 'মানচিত্রে কী দেখবেন' });
    await expect(panel).toBeVisible();
    await panel.getByTestId('filter-stage-completed').click();
    await expect(page).toHaveURL(/[?&]stage=completed\b/);
    await expect(page.getByTestId('filters-badge')).toBeVisible();

    // The tiles are asked for again with the filter; the map itself stays.
    await expect
      .poll(() => page.evaluate(() => (window.__deshmap!.getMap().getSource('dm-places') as unknown as { tiles: string[] }).tiles[0]))
      .toContain('stage=completed');
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__firstMap === window.__deshmap)).toBe(true);
    await expect(page.getByTestId('map-legend')).toContainText('বেছে নেওয়া কাজ');

    // The sheet counts the chosen stage, and the feed's section for it says the same number.
    const done = page.getByTestId('now-summary').locator('[data-stage=completed]');
    await expect(done).toBeAttached();
    const n = Number(await done.getAttribute('data-n'));
    await expect(page.locator('section[data-section=completed] h2 .num')).toBeAttached();
    expect(numberIn((await page.locator("section[data-section=completed] h2 .num").textContent()) ?? "")).toBe(n);

    // The metric changes the shading at once and is kept in the address too.
    await panel.getByText('টাকার অঙ্ক', { exact: true }).click();
    await expect(page).toHaveURL(/[?&]metric=taka\b/);
    await expect(page.getByTestId('map-legend')).toHaveAttribute('data-metric', 'taka');
    expect(JSON.stringify(await page.evaluate(() => window.__deshmap!.getMap().getPaintProperty('dm-place-fill', 'fill-color')))).toContain('"ct"');

    await panel.getByTestId('filters-clear').click();
    await expect(page).not.toHaveURL(/stage=/);
    await panel.getByTestId('filters-done').click();
    await expect(panel).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__firstMap === window.__deshmap)).toBe(true);
  });

  test('the fiscal year slider writes a range of years', async ({ page }) => {
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('layers').click();
    const low = page.getByTestId('filter-fy').locator('[data-thumb=low]');
    await low.focus();
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/[?&]fy=2024-25\.\.2026-27\b/);
    await expect(low).toHaveAttribute('aria-valuetext', '২০২৪-২৫');
  });
});

test.describe('map in English', () => {
  test('names, counts and the legend are in English', async ({ page }) => {
    await page.goto('/?place=U-166&lang=en');
    await mapReady(page);
    await mapIdle(page);
    await expect(page.getByTestId('place-title')).toHaveText('Kapasia Upazila');
    await expect(page.getByTestId('place-now')).toContainText(/\d+ works? now/);
    await expect(page.getByTestId('map-legend')).toContainText('Works now');
    await expect.poll(() => chipOf(page, 'U-166')).toMatch(/^\d[\d,.]* works?$/);
    expect(numberIn((await chipOf(page, 'U-166'))!)).toBe(numberIn((await page.getByTestId('place-now').textContent())!));
  });
});

// Review round 1 (9 Dec 2026): Back from a work page put the sheet at half with the feed at its top,
// and "back to the map" on every page went to the country view.
test.describe('map: back from a work, where the visitor was', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'the sheet is a panel on wide screens');

  test('Back and "back to the map" both return to the place, its sheet and the card', async ({ page }) => {
    test.slow();
    await page.goto('/?place=U-166');
    await mapReady(page);
    await page.getByTestId('sheet-handle').focus();
    await page.keyboard.press('End');
    await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'full');
    const body = page.locator('.dm-sheet-body');
    await body.evaluate((el) => (el.scrollTop = 1500));
    const before = await body.evaluate((el) => el.scrollTop);
    expect(before).toBeGreaterThan(1000);
    // A card in sight.
    const cards = page.getByTestId('work-card');
    let index = -1;
    for (let i = 0; i < (await cards.count()); i++) {
      const box = await cards.nth(i).boundingBox();
      if (box && box.y > 120 && box.y < 600) {
        index = i;
        break;
      }
    }
    expect(index).toBeGreaterThanOrEqual(0);
    // The card the visitor opens is the one they should find again.
    const workId = await cards.nth(index).getAttribute('data-work-id');
    const card = page.locator(`[data-testid=work-card][data-work-id="${workId}"]`).first();
    await card.locator('a').first().click();
    await page.waitForURL(/\/w\//, { timeout: 60_000 });

    await page.goBack();
    await expect(page).toHaveURL(/[?&]place=U-166\b/);
    await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'full');
    await expect.poll(() => body.evaluate((el) => el.scrollTop), { timeout: 15_000 }).toBeGreaterThan(before / 2);
    await expect(card).toBeInViewport({ timeout: 15_000 });

    await card.locator('a').first().click();
    await page.waitForURL(/\/w\//, { timeout: 60_000 });
    await page.getByTestId('back-to-map').click();
    await expect(page).toHaveURL(/\/\?place=U-166\b/, { timeout: 60_000 });
    await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'full');
    await expect.poll(() => body.evaluate((el) => el.scrollTop), { timeout: 15_000 }).toBeGreaterThan(before / 2);
    await expect(card).toBeInViewport({ timeout: 15_000 });
  });
});

// Review round 3: blue road lines on a union view read as rivers; the key says what lines and dots are.
test.describe('the key at the union tier', () => {
  test('names road lines and works at a known spot', async ({ page }) => {
    await page.goto('/?place=UN-3485');
    await mapReady(page);
    await mapIdle(page);
    await expect(page.getByTestId('map-legend')).toHaveAttribute('data-tier', 'union');
    await expect(page.getByTestId('legend-marks')).toContainText('রাস্তার কাজ');
    await expect(page.getByTestId('legend-marks')).toContainText('ঠিক জায়গার কাজ');
    // card K1: a road found by its name in the title is drawn thinner, and the key says so
    await expect(page.getByTestId('legend-lines-named')).toContainText('শিরোনামে নাম থাকা রাস্তা');
  });
});
