import type { BrowserContext, Page } from '@playwright/test';
import { expect, mapIdle, mapReady, SCREENSHOTS, test } from './fixtures';

// The live map (docs/DESIGN.md "Live map"; src/components/live): the round button follows the
// visitor, turns with the phone where it has a compass, says when a union boundary is crossed, and
// keeps the position on the phone. Faked here: the GPS by Playwright's geolocation, the compass by
// `deviceorientationabsolute` events, the vibration by a stand-in that counts.

// A walk north-east from Bhakurta union into Tetuljhora union (Savar, Dhaka), both with works now.
// With the phone's own outline files (public/geo) the line is at about 90.2794°E 23.7753°N (found
// with the near-me lookup itself, docs/handoff/24-x1-live-map.md); Tetuljhora goes on for 2 km.
const FROM = { longitude: 90.2759, latitude: 23.7721 }; // about 500 m inside Bhakurta
const TO = { longitude: 90.2828, latitude: 23.7784 }; // about 500 m inside Tetuljhora
const STEPS = 25; // a fix every 40 m
const START = { ...FROM, accuracy: 10 };

/** Walks from FROM to TO, one fix at a time. */
async function walk(page: Page, context: BrowserContext, { accuracy = 10, pause = 350 } = {}) {
  for (let i = 1; i <= STEPS; i++) {
    const f = i / STEPS;
    await context.setGeolocation({ longitude: FROM.longitude + (TO.longitude - FROM.longitude) * f, latitude: FROM.latitude + (TO.latitude - FROM.latitude) * f, accuracy });
    await page.waitForTimeout(pause);
  }
}

const nfc = (s: string | null | undefined) => (s ?? '').normalize('NFC');

/** Stand-in for navigator.vibrate that remembers what it was asked. */
async function countBuzzes(context: BrowserContext) {
  await context.addInitScript(() => {
    const w = window as unknown as { __buzz: unknown[] };
    w.__buzz = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern: unknown) => (w.__buzz.push(pattern), true) });
  });
}

async function liveState(page: Page) {
  return page.getByTestId('near-me').getAttribute('data-live');
}

/** Where the live dot is on the screen (its centre), and the map's camera. */
async function camera(page: Page) {
  return page.evaluate(() => {
    const map = window.__deshmap!.getMap();
    const dot = document.querySelector('[data-testid=live-dot]')!.getBoundingClientRect();
    return { zoom: map.getZoom(), bearing: map.getBearing(), centre: map.getCenter().toArray(), dot: [dot.x + dot.width / 2, dot.y + dot.height / 2] };
  });
}

/**
 * Where the dot should stand: two thirds of the way down the map that can be seen, from under the
 * search pill (76 px) to the sheet, or on a phone to the legend, which stands over the map's foot.
 */
async function dotHome(page: Page, phone: boolean): Promise<number> {
  const mapBox = (await page.getByTestId('map').boundingBox())!;
  const sheetTop = (await page.getByTestId('sheet').boundingBox())!.y;
  const legendTop = (await page.locator('[data-map-overlay]').boundingBox())!.y;
  const bottom = phone ? Math.min(sheetTop, legendTop - 12) : mapBox.y + mapBox.height;
  return 76 + ((bottom - 76) * 2) / 3;
}

/** Waits until the camera has come to rest (the glide onto the visitor done): the same for three looks in a row. */
async function settled(page: Page) {
  let last = '';
  let same = 0;
  await expect
    .poll(async () => {
      const now = JSON.stringify(await camera(page));
      same = now === last ? same + 1 : 0;
      last = now;
      return same >= 2;
    }, { intervals: [300] })
    .toBe(true);
}

/**
 * Chrome answers DeviceOrientationEvent.requestPermission() from the motion sensors' permissions
 * (granted by default on a phone; not in a test browser): granted here as a phone has them.
 */
const SENSORS = ['geolocation', 'accelerometer', 'gyroscope', 'magnetometer'];

/** A compass reading as Chrome on Android sends it: alpha counter-clockwise from north. */
async function compass(page: Page, alpha: number) {
  await page.evaluate((a) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { alpha: a, beta: 0, gamma: 0, absolute: true })), alpha);
}

test.describe('live map', () => {
  test('walking across a union boundary: the map follows, the notice names the new union, the phone buzzes once, nothing is sent', async ({ page, context }, testInfo) => {
    test.slow();
    await countBuzzes(context);
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    const asked: string[] = [];
    page.on('request', (r) => asked.push(r.url()));

    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();

    // As "near me" always did: the upazila is chosen and the sheet says where; now the map follows.
    await expect(page).toHaveURL(/[?&]place=U-153\b/);
    await expect.poll(() => liveState(page)).toBe('following');
    await expect(page.getByTestId('near-me')).toHaveAttribute('aria-label', 'আপনাকে অনুসরণ করছে');
    await expect(page.getByTestId('live-dot')).toBeVisible();
    await expect.poll(async () => (await camera(page)).zoom, { timeout: 15_000 }).toBeGreaterThan(14.5);
    // The first place after a tap is on the sheet (the near-me card), not said twice.
    await expect.poll(async () => nfc(await page.getByTestId('near-me-card').textContent())).toContain(nfc('ভাকুর্তা'));
    await expect(page.getByTestId('live-notice')).toHaveCount(0);

    // The dot sits two thirds of the way down the map that can be seen: under the search pill, above
    // the sheet, and on a phone above the legend, which stands over the map's foot in its column.
    await settled(page);
    const before = await camera(page);
    expect(Math.abs(before.dot[1] - (await dotHome(page, testInfo.project.name === 'phone')))).toBeLessThan(4);

    // The works around with no exact site, from the tiles on the phone.
    await expect(page.getByTestId('live-find')).toHaveText(/^খুঁজে দিন · [০-৯]+$/);

    await walk(page, context);
    await expect(page.getByTestId('live-notice')).toBeVisible({ timeout: 10_000 });
    // It leaves by itself after 6 s, but not while it has the focus (or a finger).
    await page.getByTestId('live-notice-see').focus();
    await expect.poll(async () => nfc(await page.getByTestId('live-notice').textContent())).toContain(nfc('আপনি এখন তেঁতুলঝোড়া ইউনিয়নে'));
    // The count is the map's own (the chip's), from the tiles on the phone.
    await expect.poll(async () => nfc(await page.getByTestId('live-notice').textContent())).toMatch(/এখানে [০-৯,]+টি কাজ/);
    expect(await page.evaluate(() => (window as unknown as { __buzz: unknown[] }).__buzz)).toEqual([20]);
    // The card on the upazila's sheet walked along too.
    await expect.poll(async () => nfc(await page.getByTestId('near-me-card').textContent())).toContain(nfc('তেঁতুলঝোড়া'));
    await page.screenshot({ path: `${SCREENSHOTS}/live-crossing-${testInfo.project.name}.png` });

    const said = Number([...(/এখানে ([০-৯]+)টি কাজ/.exec(nfc(await page.getByTestId('live-notice').textContent()))![1])].map((d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).join(''));

    // "See" opens the union's sheet and keeps following (the notice leaves by itself after 6 s).
    await page.getByTestId('live-notice-see').click();
    await expect(page).toHaveURL(/[?&]place=UN-3369\b/);
    expect(await liveState(page)).toBe('following');
    await expect(page.getByTestId('live-notice')).toHaveCount(0);
    // The notice's number is the sheet's (the map and the feed count alike).
    await expect(page.getByTestId('now-summary')).toHaveAttribute('data-n', String(said));


    // The camera came along: the map's centre moved north-east with the walk, and the dot is where it was on the screen.
    await page.waitForTimeout(1200);
    const after = await camera(page);
    expect(after.centre[1]).toBeGreaterThan(before.centre[1] + 0.005);
    expect(after.centre[0]).toBeGreaterThan(before.centre[0] + 0.005);
    expect(Math.abs(after.dot[1] - before.dot[1])).toBeLessThan(6);
    expect(Math.abs(after.dot[0] - before.dot[0])).toBeLessThan(6);

    // Nothing that went to the server carries the position: place ids, outline files and tiles only.
    for (const url of asked) expect(url, url).not.toMatch(/90\.2[78]\d|23\.77\d|lat=|lng=|lon=/);
    const geo = [...new Set(asked.filter((u) => u.includes('/geo/')).map((u) => new URL(u).pathname.replace(/^\/geo\/[0-9a-f]+\//, '')))];
    // The same files for everyone: the districts, then Dhaka district (and a neighbour read near its border).
    expect(geo).toContain('districts.json');
    for (const file of geo) expect(file).toMatch(/^(districts\.json|d\/D-\d+\.json)$/);
  });

  test('the compass: turning with the visitor the short way round, a cone as wide as the compass is unsure', async ({ page, context }) => {
    test.slow();
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');

    // Facing west (alpha 90 → heading 270): the cone points there; the map stays north-up while only following.
    await compass(page, 90);
    await expect(page.getByTestId('live-cone')).toBeVisible();
    await expect(page.getByTestId('live-cone')).toHaveAttribute('data-width', '60');
    await page.waitForTimeout(600);
    expect(Math.abs((await camera(page)).bearing)).toBeLessThan(0.5);

    // Second press: turning with you. The map turns so that west is up.
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('heading');
    await expect(page.getByTestId('near-me')).toHaveAttribute('aria-label', 'আপনার দিকে ঘুরছে');
    await expect.poll(async () => (await camera(page)).bearing).toBeCloseTo(-90, 0);

    // From 270 to 10 the short way: through north, never through south.
    await compass(page, 350);
    const seen: number[] = [];
    for (let i = 0; i < 12; i++) {
      seen.push((await camera(page)).bearing);
      await page.waitForTimeout(40);
    }
    await expect.poll(async () => (await camera(page)).bearing).toBeCloseTo(10, 0);
    for (const b of seen) expect(Math.abs(b), `bearing ${b}`).toBeLessThanOrEqual(91);

    // Third press: off. North-up again, the dot gone.
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('off');
    await expect.poll(async () => page.evaluate(() => window.__deshmap!.getMap().getBearing())).toBeCloseTo(0, 1);
    await expect(page.getByTestId('live-dot')).toHaveCount(0);
  });

  test('without a compass the second press turns following off (no "turning with you" to offer)', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await expect(page.getByTestId('live-cone')).toBeHidden();
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('off');
  });

  test('a drag takes the map; "Back to me" gives it back', async ({ page, context }, testInfo) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await expect.poll(async () => (await camera(page)).zoom, { timeout: 15_000 }).toBeGreaterThan(14.5);
    await settled(page);
    const home = await dotHome(page, testInfo.project.name === 'phone');
    expect(Math.abs((await camera(page)).dot[1] - home)).toBeLessThan(4);

    const box = (await page.getByTestId('map').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + 160;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 60, y + 40, { steps: 6 });
    await page.mouse.move(x - 120, y + 80, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => liveState(page)).toBe('free');
    await expect(page.getByTestId('near-me')).toHaveAttribute('aria-label', 'আমার কাছে ফিরুন');
    const back = page.getByTestId('live-back');
    await expect(back).toBeVisible();
    // A new fix does not pull the map back while the visitor has it (once the drag's own glide is over).
    await settled(page);
    const moved = await camera(page);
    await context.setGeolocation({ ...START, latitude: START.latitude + 0.0004 });
    await page.waitForTimeout(800);
    expect((await camera(page)).centre).toEqual(moved.centre);

    await back.click();
    await expect.poll(() => liveState(page)).toBe('following');
    await expect(back).toHaveCount(0);
    await settled(page);
    expect(Math.abs((await camera(page)).dot[1] - home)).toBeLessThan(4);
    expect(Math.abs((await camera(page)).dot[0] - (await page.getByTestId('map').boundingBox())!.width / 2 - (await page.getByTestId('map').boundingBox())!.x)).toBeLessThan(4);
  });

  test('a rough position says so, and the dot is a hollow ring', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ ...START, accuracy: 140 });
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await expect(page.getByTestId('live-rough')).toHaveText('আপনার অবস্থান মোটামুটি (± ১৫০ মিটার)');
    await expect(page.getByTestId('live-dot')).toHaveAttribute('data-rough', 'true');
    await context.setGeolocation({ ...START, accuracy: 12 });
    await expect(page.getByTestId('live-rough')).toHaveCount(0);
    await expect(page.getByTestId('live-dot')).toHaveAttribute('data-rough', 'false');
  });

  test('a pin within 300 m pulses once; never again in the visit', async ({ page, context }) => {
    // 100 m south of a work under way with an exact site (C-2724896, Rangpur division).
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ longitude: 89.40904, latitude: 25.12712, accuracy: 10 });
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await expect(page.locator('[data-testid=live-pulse]').first()).toBeAttached({ timeout: 20_000 });
    // One ring that spreads and fades: gone after 1.2 s, and not drawn again for the same work.
    await expect(page.locator('[data-testid=live-pulse]')).toHaveCount(0, { timeout: 5000 });
    await context.setGeolocation({ longitude: 89.40904, latitude: 25.12722, accuracy: 10 });
    await page.waitForTimeout(3000);
    await expect(page.locator('[data-testid=live-pulse]')).toHaveCount(0);
  });

  test('battery: nothing runs while the page is hidden, and it picks up again when shown', async ({ page, context }) => {
    await context.addInitScript(() => {
      const geo = navigator.geolocation;
      const w = window as unknown as { __watches: number };
      w.__watches = 0;
      const watch = geo.watchPosition.bind(geo);
      const clear = geo.clearWatch.bind(geo);
      geo.watchPosition = (...args: Parameters<Geolocation['watchPosition']>) => (w.__watches++, watch(...args));
      geo.clearWatch = (id: number) => (w.__watches--, clear(id));
    });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    const watches = () => page.evaluate(() => (window as unknown as { __watches: number }).__watches);
    expect(await watches()).toBe(1);
    const setHidden = (hidden: boolean) =>
      page.evaluate((h) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await settled(page);
    await setHidden(true);
    expect(await watches()).toBe(0);
    const at = await camera(page);
    await context.setGeolocation({ ...START, latitude: START.latitude + 0.002 });
    await page.waitForTimeout(1000);
    expect((await camera(page)).centre).toEqual(at.centre);
    await setHidden(false);
    expect(await watches()).toBe(1);
    await expect.poll(async () => (await camera(page)).centre[1]).toBeGreaterThan(at.centre[1] + 0.0015);
  });

  test('reduced motion: following jumps instead of gliding, and the camera still follows', async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    // No glide: the first frame after the fix is already at the follow zoom.
    await expect.poll(async () => (await camera(page)).zoom, { timeout: 5000 }).toBe(15);
    await settled(page);
    const before = await camera(page);
    await context.setGeolocation({ ...START, latitude: START.latitude + 0.001 });
    await expect.poll(async () => (await camera(page)).centre[1]).toBeCloseTo(before.centre[1] + 0.001, 5);
    // And the dot is where it was on the screen.
    expect(Math.abs((await camera(page)).dot[1] - before.dot[1])).toBeLessThan(1);
  });

  test('location refused: the picker and search, a word on how to allow it later, and the map as it was', async ({ page }) => {
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    const picker = page.getByRole('dialog', { name: 'এলাকা বেছে নিন' });
    await expect(picker).toBeVisible();
    await expect(picker.getByTestId('picker-notice')).toContainText('অবস্থান পাওয়া যায়নি');
    await expect(picker.getByTestId('picker-notice')).toContainText('পরে চালু করতে');
    expect(await liveState(page)).toBe('off');
    await expect(page.getByTestId('live-dot')).toHaveCount(0);
    // Nothing broke: choosing a place still works.
    await picker.locator('[data-place="DIV-3"]').click();
    await expect(page.getByRole('dialog', { name: 'ঢাকা বিভাগের জেলাগুলো' })).toBeVisible();
    // It never asks again by itself: a new visit opens without following.
    await page.goto('/');
    await mapReady(page);
    await page.waitForTimeout(1500);
    expect(await liveState(page)).toBe('off');
  });

  test('a device that allowed location before opens on the live map, following, without a tap', async ({ page, context }) => {
    test.slow();
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');

    const again = await context.newPage();
    await again.goto('/');
    await mapReady(again);
    await expect.poll(() => liveState(again), { timeout: 20_000 }).toBe('following');
    await expect(again).toHaveURL(/[?&]place=U-153\b/);
    // The map stays the first screen: the sheet at its lowest stop, and the place it is in said once.
    await expect(again.getByTestId('sheet')).toHaveAttribute('data-stop', 'peek');
    await expect.poll(async () => nfc(await again.getByTestId('live-notice').textContent()), { timeout: 15_000 }).toContain(nfc('ভাকুর্তা ইউনিয়নে'));
    await again.close();
  });
});

test.describe('live map, a later visit without the permission', () => {
  test('never asks by itself: a device that followed before but no longer has the permission opens the last place', async ({ page, context }) => {
    await context.addInitScript(() => {
      localStorage.setItem('deshmap.live.v1', '1');
      localStorage.setItem('deshmap.lastPlace', JSON.stringify({ placeId: 'U-166', tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', bbox: null }));
      (window as unknown as { __asked: number }).__asked = 0;
      const geo = navigator.geolocation;
      geo.watchPosition = () => ((window as unknown as { __asked: number }).__asked++, 0);
      geo.getCurrentPosition = () => void (window as unknown as { __asked: number }).__asked++;
    });
    await page.goto('/');
    await mapReady(page);
    await expect(page).toHaveURL(/[?&]place=U-166\b/);
    expect(await liveState(page)).toBe('off');
    expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(0);
  });
});

// docs/DESIGN.md: phones first, both languages, both themes. Look at these.
test.describe('live map screenshots', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) > 400, 'phone only');
  for (const lang of ['bn', 'en'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${lang} ${scheme}`, async ({ page, context }) => {
        test.slow();
        await page.emulateMedia({ colorScheme: scheme });
        await context.grantPermissions(SENSORS);
        await context.setGeolocation({ ...START, accuracy: 25 });
        await page.goto(`/?lang=${lang}`);
        await mapReady(page);
        await page.getByTestId('near-me').click();
        await expect.poll(() => liveState(page)).toBe('following');
        await compass(page, 20);
        await page.getByTestId('near-me').click();
        await expect.poll(() => liveState(page)).toBe('heading');
        // Down to the peek so the map, the dot and its cone are in view.
        await page.getByTestId('sheet-handle').focus();
        await page.keyboard.press('Home');
        await settled(page);
        await mapIdle(page);
        await expect(page.getByTestId('live-dot')).toBeInViewport();
        await page.screenshot({ path: `${SCREENSHOTS}/live-${lang}-${scheme}.png` });

        // Walked across: the notice and the "Find it" chip.
        await walk(page, context, { accuracy: 25, pause: 250 });
        await expect(page.getByTestId('live-notice')).toBeVisible({ timeout: 10_000 });
        await settled(page);
        await page.screenshot({ path: `${SCREENSHOTS}/live-notice-${lang}-${scheme}.png` });
      });
    }
  }
});
