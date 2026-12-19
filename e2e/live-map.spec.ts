import type { BrowserContext, Page } from '@playwright/test';
import { expect, mapAtRest, mapIdle, mapReady, SCREENSHOTS, test } from './fixtures';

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

/**
 * Waits until the camera has come to rest (the glide onto the visitor done): the live layer's frame
 * loop has stopped (`data-moving`; a long software-drawn frame alone looked like rest) and the
 * camera is the same for three looks in a row.
 */
async function settled(page: Page) {
  let last = '';
  let same = 0;
  await expect
    .poll(async () => {
      if ((await page.getByTestId('live-here').getAttribute('data-moving')) === 'true') return false;
      const now = JSON.stringify(await camera(page));
      same = now === last ? same + 1 : 0;
      last = now;
      return same >= 2;
    // (a longer wait than expect's 15 s: under a full parallel run the glide took longer and this
    // poll timed out twice in the stage 1 integration runs)
    }, { intervals: [300], timeout: 40_000 })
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
    // The card on the upazila's sheet walked along too, in the notice's words ("now", not "probably").
    await expect.poll(async () => nfc(await page.getByTestId('near-union').textContent())).toBe(nfc('আপনি এখন তেঁতুলঝোড়া ইউনিয়নে আছেন।'));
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

  test('standing still with a compass, the map is not drawn again (following, and turning with you)', async ({ page, context }) => {
    test.slow();
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await compass(page, 90);
    await settled(page);
    await mapAtRest(page);
    // Three seconds of what a phone lying on a table sends: sixty readings a second, the same one
    // or one that trembles by tenths of a degree. Counted: the map's renders and camera jumps.
    const still = (tremor: number) =>
      page.evaluate(
        (tremor) =>
          new Promise<{ renders: number; jumps: number }>((resolve) => {
            const map = window.__deshmap!.getMap() as unknown as { jumpTo: (o: unknown) => unknown; on: (t: string, f: () => void) => void; off: (t: string, f: () => void) => void };
            let renders = 0;
            let jumps = 0;
            const jumpTo = map.jumpTo;
            map.jumpTo = function (this: unknown, o: unknown) {
              jumps++;
              return jumpTo.call(this, o);
            };
            const rendered = () => renders++;
            map.on('render', rendered);
            let i = 0;
            const timer = window.setInterval(() => {
              i++;
              window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { alpha: 90 + (i % 2 ? tremor : -tremor), beta: 40, gamma: 0, absolute: true }));
            }, 16);
            window.setTimeout(() => {
              window.clearInterval(timer);
              map.off('render', rendered);
              map.jumpTo = jumpTo;
              resolve({ renders, jumps });
            }, 3000);
          }),
        tremor,
      );
    for (const tremor of [0, 0.3]) expect(await still(tremor), `following, tremor ${tremor}°`).toEqual({ renders: 0, jumps: 0 });

    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('heading');
    await settled(page);
    await mapAtRest(page);
    for (const tremor of [0, 0.3]) expect(await still(tremor), `turning with you, tremor ${tremor}°`).toEqual({ renders: 0, jumps: 0 });
    // A turn can end a hair short of the heading (an eighth of a degree), where a phone's short
    // frames each move it less than the camera counts as a change: the map still comes to rest on
    // the heading and the loop stops (it ran on for ever before, 20 Dec 2026). A fix that only
    // changes the accuracy wakes the loop without moving the camera.
    await page.evaluate(() => window.__deshmap!.getMap().jumpTo({ bearing: -90 + 0.125 }));
    await mapAtRest(page);
    await context.setGeolocation({ ...START, accuracy: 12 });
    await settled(page);
    expect((await camera(page)).bearing).toBeCloseTo(-90, 3);
    // A real turn still turns the map.
    await compass(page, 60);
    await expect.poll(async () => (await camera(page)).bearing).toBeCloseTo(-60, 0);
  });

  test('the first glide from the country view brings the dot straight onto its place, never off the screen', async ({ page, context }, testInfo) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    const startZoom = await page.evaluate(() => window.__deshmap!.getMap().getZoom());
    expect(startZoom).toBeLessThan(9);
    // Every frame from the press until the camera rests: where the dot is on the screen.
    await page.evaluate(() => {
      const w = window as unknown as { __track: { y: number; x: number; zoom: number }[] };
      w.__track = [];
      let frames = 0;
      const loop = () => {
        const dot = document.querySelector('[data-testid=live-dot]')?.getBoundingClientRect();
        if (dot) w.__track.push({ x: dot.x + dot.width / 2, y: dot.y + dot.height / 2, zoom: window.__deshmap!.getMap().getZoom() });
        if (w.__track.length < 400 && ++frames < 3000) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await settled(page);
    const track = await page.evaluate(() => (window as unknown as { __track: { y: number; x: number; zoom: number }[] }).__track);
    const home = (await camera(page)).dot;
    const viewport = page.viewportSize()!;
    // A software-drawn map gives few frames: enough to see a swing (the check saw the dot 485 px above the screen).
    expect(track.length).toBeGreaterThan(5);
    expect((await camera(page)).zoom).toBe(15);
    const far = (p: { x: number; y: number }) => Math.hypot(p.x - home[0], p.y - home[1]);
    let worst = 0;
    for (let i = 0; i < track.length; i++) {
      const p = track[i];
      expect(p.y, `frame ${i}: the dot on the screen`).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(viewport.height);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(viewport.width);
      // Never further from its place than it started (give or take the sheet rising to half meanwhile).
      worst = Math.max(worst, far(p) - far(track[0]));
    }
    testInfo.annotations.push({ type: 'glide', description: `${track.length} frames, from ${far(track[0]).toFixed(0)} px away, worst outward ${worst.toFixed(0)} px` });
    expect(worst).toBeLessThan(40);
  });

  test('no fix in time is not a refusal: one coarse try, then the picker without advice to allow location', async ({ page, context }) => {
    // Indoors: the precise watch times out; the coarse fix fails too.
    await context.addInitScript(() => {
      const geo = navigator.geolocation;
      const w = window as unknown as { __coarse: PositionOptions[] };
      w.__coarse = [];
      const err = (code: number) => ({ code, message: '', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }) as GeolocationPositionError;
      geo.watchPosition = (_ok, fail) => (window.setTimeout(() => fail?.(err(3)), 300), 1);
      geo.clearWatch = () => {};
      geo.getCurrentPosition = (_ok, fail, options) => {
        w.__coarse.push(options ?? {});
        window.setTimeout(() => fail?.(err(2)), 300);
      };
    });
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    const picker = page.getByRole('dialog', { name: 'এলাকা বেছে নিন' });
    await expect(picker).toBeVisible();
    await expect(picker.getByTestId('picker-notice')).toContainText('অবস্থান পাওয়া যায়নি');
    await expect(picker.getByTestId('picker-notice')).toContainText('খোলা জায়গায় বা জানালার পাশে গিয়ে আবার চেষ্টা করুন');
    await expect(picker.getByTestId('picker-notice')).not.toContainText('পরে চালু করতে');
    expect(await page.evaluate(() => (window as unknown as { __coarse: PositionOptions[] }).__coarse)).toEqual([{ enableHighAccuracy: false, maximumAge: 300_000, timeout: 20_000 }]);
    expect(await liveState(page)).toBe('off');
  });

  // Stage 1 fixes (X1 check minors): the coarse fix no longer waits for the precise watch's 20 s
  // timeout; the arrow keys let go of following as a drag does.
  test('a precise watch that stays silent: the coarse fix is asked for after 5 s, not 20', async ({ page, context }) => {
    await context.addInitScript(() => {
      const geo = navigator.geolocation;
      const w = window as unknown as { __coarseAt: number[] };
      w.__coarseAt = [];
      geo.watchPosition = () => 1;
      geo.clearWatch = () => {};
      geo.getCurrentPosition = (ok) => {
        w.__coarseAt.push(performance.now());
        window.setTimeout(() => ok({ coords: { longitude: 90.2759, latitude: 23.7721, accuracy: 400, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() } as unknown as GeolocationPosition), 100);
      };
    });
    await page.goto('/');
    await mapReady(page);
    const pressed = await page.evaluate(() => performance.now());
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page), { timeout: 12_000 }).toBe('following');
    const asked = await page.evaluate(() => (window as unknown as { __coarseAt: number[] }).__coarseAt);
    expect(asked).toHaveLength(1);
    expect(asked[0] - pressed).toBeLessThan(10_000);
  });

  test('the arrow keys take the map as a drag does', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await settled(page);
    await page.locator('.maplibregl-canvas').focus();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => liveState(page)).toBe('free');
  });

  test('no precise fix, but a coarse one: it follows, and says the position is rough', async ({ page, context }) => {
    await context.addInitScript(() => {
      const geo = navigator.geolocation;
      const err = { code: 3, message: '', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError;
      geo.watchPosition = (_ok, fail) => (window.setTimeout(() => fail?.(err), 300), 1);
      geo.clearWatch = () => {};
      geo.getCurrentPosition = (ok) =>
        void window.setTimeout(() => ok({ coords: { longitude: 90.2759, latitude: 23.7721, accuracy: 400, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() } as unknown as GeolocationPosition), 300);
    });
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await expect(page).toHaveURL(/[?&]place=U-153\b/);
    await expect(page.getByTestId('live-rough')).toHaveText('আপনার অবস্থান মোটামুটি (± ৪০০ মিটার)');
  });
});

// Two fingers and the cards over the map: a phone's.
test.describe('live map on a phone', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) > 400, 'phone only');

  test('a pinch keeps following, though the point between the fingers moves as real fingers do', async ({ page, context }, testInfo) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await expect.poll(async () => (await camera(page)).zoom, { timeout: 15_000 }).toBeGreaterThan(14.5);
    await page.getByTestId('sheet-handle').focus();
    await page.keyboard.press('Home');
    await settled(page);
    const home = await dotHome(page, true);
    const before = await camera(page);
    expect(Math.abs(before.dot[1] - home)).toBeLessThan(4);

    // Two fingers 80 px apart spreading to 272 px, while the point between them drifts 20 px right.
    const cdp = await context.newCDPSession(page);
    const fingers = (spread: number, drift: number) => [
      { x: 180 - spread + drift, y: 400, id: 1 },
      { x: 180 + spread + drift, y: 400, id: 2 },
    ];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40, 0) });
    for (let i = 1; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(40 + i * 8, (20 * i) / 12) });
      await page.waitForTimeout(30);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    expect(await liveState(page)).toBe('following');
    await expect(page.getByTestId('live-back')).toHaveCount(0);
    await settled(page);
    const after = await camera(page);
    testInfo.annotations.push({ type: 'pinch', description: `zoom ${before.zoom.toFixed(2)} → ${after.zoom.toFixed(2)}` });
    expect(after.zoom).toBeGreaterThan(before.zoom + 1);
    // And the camera came back: the dot where following puts it.
    expect(Math.abs(after.dot[1] - home)).toBeLessThan(4);
    expect(Math.abs(after.dot[0] - 180)).toBeLessThan(4);

    // One finger is still a drag, which takes the map.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 300, id: 1 }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180 - i * 10, y: 300 + i * 6, id: 1 }] });
      await page.waitForTimeout(30);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => liveState(page)).toBe('free');
  });

  test('at the half stop the boundary notice does not cover the dot and its cone; gone, the dot goes back', async ({ page, context }) => {
    test.slow();
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(START);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(() => liveState(page)).toBe('following');
    await compass(page, 0);
    await expect(page.getByTestId('live-cone')).toBeVisible();
    await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'half');
    await settled(page);
    const home = await dotHome(page, true);
    expect(Math.abs((await camera(page)).dot[1] - home)).toBeLessThan(4);

    await walk(page, context);
    const notice = page.getByTestId('live-notice');
    await expect(notice).toBeVisible({ timeout: 10_000 });
    // Held by the focus, so it stays while it is measured.
    await page.getByTestId('live-notice-see').focus();
    await settled(page);
    const foot = await notice.evaluate((el) => el.getBoundingClientRect().bottom);
    const dot = (await camera(page)).dot;
    const cone = (await page.getByTestId('live-cone').boundingBox())!;
    // The dot well below the card, and its cone too but for the far tip, where it has faded out.
    expect(dot[1] - 11).toBeGreaterThan(foot + 30);
    expect(cone.y).toBeGreaterThan(foot - 12);
    await page.screenshot({ path: `${SCREENSHOTS}/live-notice-half.png` });

    await notice.getByRole('button', { name: 'বন্ধ করুন' }).click();
    await expect(notice).toHaveCount(0);
    await settled(page);
    expect(Math.abs((await camera(page)).dot[1] - home)).toBeLessThan(4);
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
