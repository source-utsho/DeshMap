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
    const found = map.queryRenderedFeatures({ layers: ['dm-chip-selected', 'dm-chips'] }).find((f) => f.properties.id === id);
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
    const f = map.queryRenderedFeatures({ layers: ['dm-chips', 'dm-chip-selected'] }).find((x) => x.properties.id === id);
    if (!f) return null;
    const p = map.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates);
    return { x: p.x + canvas.left, y: p.y + canvas.top };
  }, placeId);
}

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

    const drawn = await page.evaluate(() => {
      const map = window.__deshmap!.getMap();
      return {
        fills: map.queryRenderedFeatures({ layers: ['dm-place-fill'] }).length,
        chips: map.queryRenderedFeatures({ layers: ['dm-chips'] }).map((f) => String(f.properties.lw)),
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
    // Gazipur at upazila zoom; Kapasia (U-166) has a chip at its label point.
    await jump(page, [90.55, 24.05], 8.4);
    const point = await chipPoint(page, 'U-166');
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
});

test.describe('map: a work chosen by its pin', () => {
  test('a pin opens the work’s preview in the sheet, and the preview leads to the work', async ({ page }, testInfo) => {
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
      for (const f of map.queryRenderedFeatures({ layers: ['dm-pins'] })) {
        const p = map.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates);
        if (p.y > open.top && p.y < open.bottom && p.x > open.left && p.x < open.right) return { x: p.x + canvas.left, y: p.y + canvas.top, rid: String(f.properties.rid), stage: String(f.properties.st) };
      }
      return null;
    });
    expect(point, 'a pin is on screen').not.toBeNull();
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
