import { expect, mapReady, test } from './fixtures';

const VIEWPORT = { width: 360, height: 740 };
// 6rem of place name and summary, plus the rail of the three panes under it (round 2, X3: 3rem).
const RAIL = 48;
const PEEK = 96 + RAIL;
const HALF = VIEWPORT.height * 0.52;
const TOP_GAP = 8;

test.describe('sheet on a phone', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'the sheet is a panel on wide screens');

  /** The sheet's top edge once it has stopped moving. */
  async function restingTop(page: import('@playwright/test').Page, expected: number) {
    await expect
      .poll(async () => (await page.getByTestId('sheet').boundingBox())!.y, { timeout: 5_000, intervals: [100, 100, 200, 300] })
      .toBeCloseTo(expected, 0);
  }

  /** The country view opens at half (review round 1); most of these tests start from peek. */
  async function toPeek(page: import('@playwright/test').Page) {
    await page.getByRole('slider', { name: 'প্যানেল ওঠান বা নামান' }).focus();
    await page.keyboard.press('Home');
    await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'peek');
    await restingTop(page, VIEWPORT.height - PEEK);
    await page.getByRole('slider').blur();
  }

  test('starts at the peek stop: the whole country, a line that names a button on the screen, the feed hidden', async ({ page }) => {
    await page.goto('/');
    const sheet = page.getByTestId('sheet');
    await expect(sheet).toHaveAttribute('data-stop', 'peek');
    await restingTop(page, VIEWPORT.height - PEEK);
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
    // The line points at the round near-me button, which is on the screen (review round 1: it named
    // "আমার কাছে", a label no control showed).
    await expect(page.getByTestId('peek-summary')).toBeInViewport();
    await expect(page.getByTestId('peek-summary')).toContainText('ওপরে ডানের গোল বোতাম');
    const button = (await page.getByTestId('near-me').boundingBox())!;
    expect(button.x).toBeGreaterThan(VIEWPORT.width / 2);
    expect(button.y).toBeLessThan(120);
    await expect(page.getByRole('heading', { name: 'মানচিত্রে যা দেখবেন' })).toBeHidden();
  });

  // Review round 2 (9 Dec 2026): the English line was cut with an ellipsis, and a place's status line too.
  test('never cuts the first line or a place’s status line short', async ({ page }) => {
    for (const path of ['/?lang=en', '/']) {
      await page.goto(path);
      const line = page.getByTestId('peek-summary');
      // the whole line, not a part of it: the English line once wrapped and its second line was
      // below the screen at the peek stop (review round 5)
      await expect(line).toBeInViewport({ ratio: 1 });
      expect(await line.evaluate((el) => [...el.querySelectorAll('span')].every((s) => s.scrollWidth <= s.clientWidth + 1))).toBe(true);
    }
    await page.goto('/?place=UN-3483&lang=bn');
    const now = page.getByTestId('place-now');
    await expect(now).toBeVisible();
    expect(await now.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis')).toBe(true);
    // The place above is one tap up from the header (the sheet's own trail is gone).
    await expect(page.getByRole('navigation', { name: 'এলাকার ওপরের ধাপগুলো' }).getByRole('link')).toHaveAttribute('href', /[?&]place=U-166\b/);
  });

  test('reaches its three stops with the keyboard', async ({ page }) => {
    await page.goto('/');
    await toPeek(page);
    const sheet = page.getByTestId('sheet');
    const handle = page.getByRole('slider', { name: 'প্যানেল ওঠান বা নামান' });
    await handle.focus();
    await expect(handle).toHaveAttribute('aria-valuetext', 'ছোট');

    await page.keyboard.press('ArrowUp');
    await expect(sheet).toHaveAttribute('data-stop', 'half');
    await expect(handle).toHaveAttribute('aria-valuetext', 'অর্ধেক');
    await restingTop(page, VIEWPORT.height - HALF);
    await expect(page.getByRole('heading', { name: 'মানচিত্রে যা দেখবেন' })).toBeVisible();

    await page.keyboard.press('ArrowUp');
    await expect(sheet).toHaveAttribute('data-stop', 'full');
    await expect(handle).toHaveAttribute('aria-valuenow', '2');
    await restingTop(page, TOP_GAP);

    // Already at the top: one more press changes nothing.
    await page.keyboard.press('ArrowUp');
    await expect(sheet).toHaveAttribute('data-stop', 'full');

    await page.keyboard.press('Home');
    await expect(sheet).toHaveAttribute('data-stop', 'peek');
    await restingTop(page, VIEWPORT.height - PEEK);

    await page.keyboard.press('End');
    await expect(sheet).toHaveAttribute('data-stop', 'full');
    await page.keyboard.press('ArrowDown');
    await expect(sheet).toHaveAttribute('data-stop', 'half');
    await page.keyboard.press('Enter');
    await expect(sheet).toHaveAttribute('data-stop', 'full');
  });

  test('reaches its three stops by dragging, and a flick carries it', async ({ page }) => {
    await page.goto('/');
    await toPeek(page);
    const sheet = page.getByTestId('sheet');
    const x = VIEWPORT.width / 2;

    const drag = async (fromY: number, toY: number, steps: number) => {
      await page.mouse.move(x, fromY);
      await page.mouse.down();
      for (let i = 1; i <= steps; i++) await page.mouse.move(x, fromY + ((toY - fromY) * i) / steps);
      await page.mouse.up();
    };

    // Slowly up to about the middle: settles on half.
    await drag(VIEWPORT.height - PEEK + 12, VIEWPORT.height - HALF + 20, 24);
    await expect(sheet).toHaveAttribute('data-stop', 'half');
    await restingTop(page, VIEWPORT.height - HALF);

    // Slowly up to near the top: settles on full.
    await drag(VIEWPORT.height - HALF + 12, 40, 24);
    await expect(sheet).toHaveAttribute('data-stop', 'full');
    await restingTop(page, TOP_GAP);

    // A short drag that does not get half-way to the next stop springs back.
    await drag(TOP_GAP + 12, TOP_GAP + 90, 30);
    await expect(sheet).toHaveAttribute('data-stop', 'full');
    await restingTop(page, TOP_GAP);

    // A long slow drag all the way down: peek.
    await drag(TOP_GAP + 12, VIEWPORT.height - 60, 30);
    await expect(sheet).toHaveAttribute('data-stop', 'peek');
    await restingTop(page, VIEWPORT.height - PEEK);

    // The body can be dragged too while the sheet is not full: from the peek title upwards.
    // (above the rail of the three panes, whose own drags are sideways: round 2, X3)
    await drag(VIEWPORT.height - RAIL - 40, VIEWPORT.height - HALF + 40, 24);
    await expect(sheet).toHaveAttribute('data-stop', 'half');
  });

  test('a tap anywhere on the header moves it on a stop; the header’s own button keeps its tap', async ({ page }) => {
    await page.goto('/');
    await toPeek(page);
    const sheet = page.getByTestId('sheet');
    const handle = page.getByTestId('sheet-handle');
    // 44px to the finger, though the pill is a 24px band to the eye.
    expect((await handle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // The lower part of the title (the upper part lies under the handle's target, which does the same).
    await page.getByRole('heading', { level: 1 }).tap({ position: { x: 24, y: 22 } });
    await expect(sheet).toHaveAttribute('data-stop', 'half');
    await restingTop(page, VIEWPORT.height - HALF);
    await handle.tap({ position: { x: VIEWPORT.width / 2, y: 6 } });
    await expect(sheet).toHaveAttribute('data-stop', 'full');
    await page.getByText('ওপরে ডানের গোল বোতাম চাপুন').tap();
    await expect(sheet).toHaveAttribute('data-stop', 'peek');
    await restingTop(page, VIEWPORT.height - PEEK);
    // The language link lies partly under the handle's target; it still gets its own tap.
    const before = page.url();
    await page.getByTestId('lang-switch').tap();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-BD');
    expect(page.url()).not.toBe(before);
  });

  test('the full sheet scrolls its content instead of moving', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('slider').focus();
    await page.keyboard.press('End');
    await restingTop(page, TOP_GAP);
    const body = page.locator('.dm-sheet-body');
    await expect(body).toHaveCSS('overflow-y', 'auto');
    await expect(page.getByRole('radiogroup', { name: 'চেহারা বদলান' })).toBeVisible();
  });

  test('the map keeps its centre clear of the sheet', async ({ page }) => {
    await page.goto('/');
    await mapReady(page);
    const padding = () => page.evaluate(() => window.__deshmap!.getMap().getPadding());
    expect((await padding()).bottom).toBeCloseTo(PEEK, 0);
    await page.getByRole('slider').focus();
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await padding()).bottom, { timeout: 5_000 }).toBeCloseTo(HALF, 0);
    // A full sheet hides the map, so the camera stays where the half stop put it.
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'full');
    expect((await padding()).bottom).toBeCloseTo(HALF, 0);
  });

  test('jumps instead of animating when the visitor asked for less motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByRole('slider').focus();
    await page.keyboard.press('ArrowUp');
    // No waiting: the sheet is at the half stop in the same frame.
    const box = await page.getByTestId('sheet').boundingBox();
    expect(box!.y).toBeCloseTo(VIEWPORT.height - HALF, 0);
  });
});

test.describe('sheet on a wide screen', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'phones get the sheet');

  test('is a 420px left panel and the map takes the rest', async ({ page }) => {
    await page.goto('/');
    const sheet = await page.getByTestId('sheet').boundingBox();
    expect(sheet).toMatchObject({ x: 0, y: 0, width: 420, height: 900 });
    await expect(page.getByTestId('sheet-handle')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'মানচিত্রে যা দেখবেন' })).toBeVisible();
    await expect(page.getByText('আপনার এলাকার সরকারি কাজ, এক মানচিত্রে')).toBeVisible();
    const map = await page.getByTestId('map').boundingBox();
    expect(map).toMatchObject({ x: 420, y: 0, width: 1020, height: 900 });
    const pill = await page.getByTestId('search-pill').boundingBox();
    expect(pill!.x).toBeGreaterThan(420);
  });
});

// Review round 4 (10 Dec 2026): on a wide screen the round button is not at the top right, and the
// panel shows its own near-me button right below the line.
test.describe('the country panel on a wide screen', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'wide screens only');
  test('points at the buttons below it, in both languages', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('peek-summary')).toHaveText('নিচের বোতাম চাপুন, বা খুঁজুন', { useInnerText: true });
    await page.goto('/?lang=en');
    await expect(page.getByTestId('peek-summary')).toHaveText('Use the buttons below, or search', { useInnerText: true });
  });
});
