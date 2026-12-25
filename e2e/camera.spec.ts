import type { BrowserContext, Page, Request } from '@playwright/test';
import { expect, mapReady, OWN_PAGE, SCREENSHOTS, test } from './fixtures';

// Round 2, X2: the camera view (docs/DESIGN.md "Camera view"; src/components/camera). Faked here:
// the camera by Chromium's fake device (a moving test picture), the GPS by Playwright's geolocation,
// the compass by `deviceorientationabsolute` events (Android's), and an iPhone's poor compass by
// `webkitCompassHeading`/`webkitCompassAccuracy` on such an event. Expected directions are worked out
// here from the camera's own tiles with this file's own arithmetic, not the app's.

const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({ launchOptions: { args: [...WEBGL_ARGS, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

// Near Gaibandha town: about fifteen works with an exact site within a kilometre, in every direction.
const HERE = { longitude: 89.32, latitude: 25.001, accuracy: 8 };
const SENSORS = ['geolocation', 'camera', 'accelerometer', 'gyroscope', 'magnetometer'];

const phoneOnly = () => test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'the camera pane is a phone’s');

interface Work {
  rid: string;
  st: string;
  pts?: [number, number][];
  lines?: [number, number][][];
}

/** Distance (m) and bearing (°) from HERE to a work's nearest vertex: this file's own flat-earth sums. */
function where(w: Work) {
  const k = 111_320;
  const c = Math.cos((HERE.latitude * Math.PI) / 180);
  let best = { m: Infinity, b: 0 };
  for (const [lng, lat] of [...(w.pts ?? []), ...(w.lines ?? []).flat()]) {
    const dx = (lng - HERE.longitude) * k * c;
    const dy = (lat - HERE.latitude) * k;
    const m = Math.hypot(dx, dy);
    if (m < best.m) best = { m, b: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360 };
  }
  return best;
}

/** The works the camera should know of: from the same zoom-12 tile the phone fetches. */
async function nearWorks(page: Page) {
  const [x, y] = tileAt(HERE.longitude, HERE.latitude);
  const tile = (await (await page.request.get(`/api/tiles/cards/12/${x}/${y}`, { headers: OWN_PAGE })).json()) as { works: Work[] };
  return tile.works
    .map((w) => ({ ...w, ...where(w) }))
    .filter((w) => w.m <= 1000 && w.pts)
    .sort((a, b) => a.m - b.m);
}

/** A compass reading as Chrome on Android sends it, the phone held upright facing `heading`. */
async function face(page: Page, heading: number) {
  await page.evaluate((h) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { alpha: (360 - h) % 360, beta: 90, gamma: 0, absolute: true })), heading);
}

/** The "more here" count over a dozen frames: 'shown' or 'hidden' when it holds still, 'moving' while it changes. */
async function hereSettled(page: Page): Promise<'shown' | 'hidden' | 'moving'> {
  return page.getByTestId('camera-edge-here').evaluate(async (el: HTMLElement) => {
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      await new Promise(requestAnimationFrame);
      seen.add(el.hidden ? 'hidden' : `shown:${el.dataset.n}`);
    }
    return seen.size > 1 ? 'moving' : [...seen][0].startsWith('shown') ? 'shown' : 'hidden';
  });
}

/** An iPhone's reading: its own heading and how unsure it is (± degrees). */
async function iphoneCompass(page: Page, heading: number, accuracy: number) {
  await page.evaluate(
    ([h, a]) => {
      const e = new DeviceOrientationEvent('deviceorientationabsolute', { alpha: null, beta: 90, gamma: 0, absolute: false });
      Object.defineProperty(e, 'webkitCompassHeading', { value: h });
      Object.defineProperty(e, 'webkitCompassAccuracy', { value: a });
      window.dispatchEvent(e);
    },
    [heading, accuracy],
  );
}

/** Counts what the page asks of the camera and the GPS, and keeps the streams it got. */
async function watchAsks(context: BrowserContext, { refuse = false } = {}) {
  await context.addInitScript((refuseCamera) => {
    const w = window as unknown as { __asks: { camera: number; gps: number }; __streams: MediaStream[]; __sensing: { watches: number; listeners: number } };
    w.__asks = { camera: 0, gps: 0 };
    w.__streams = [];
    // Live position watches and compass listeners, to see that they stop.
    w.__sensing = { watches: 0, listeners: 0 };
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    const compassType = (type: string) => type === 'deviceorientation' || type === 'deviceorientationabsolute';
    window.addEventListener = ((type: string, ...rest: [EventListenerOrEventListenerObject, AddEventListenerOptions?]) => {
      if (compassType(type)) w.__sensing.listeners++;
      return add(type, ...rest);
    }) as typeof window.addEventListener;
    window.removeEventListener = ((type: string, ...rest: [EventListenerOrEventListenerObject, EventListenerOptions?]) => {
      if (compassType(type)) w.__sensing.listeners--;
      return remove(type, ...rest);
    }) as typeof window.removeEventListener;
    const media = navigator.mediaDevices;
    if (media) {
      const original = media.getUserMedia.bind(media);
      media.getUserMedia = (c) => {
        w.__asks.camera++;
        if (refuseCamera) return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
        return original(c).then((s) => (w.__streams.push(s), s));
      };
    }
    const geo = navigator.geolocation;
    const watch = geo.watchPosition.bind(geo);
    geo.watchPosition = (...args) => (w.__asks.gps++, w.__sensing.watches++, watch(...args));
    const clear = geo.clearWatch.bind(geo);
    geo.clearWatch = (id) => (w.__sensing.watches--, clear(id));
    const once = geo.getCurrentPosition.bind(geo);
    geo.getCurrentPosition = (...args) => (w.__asks.gps++, once(...args));
  }, refuse);
}

const sensing = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __streams: MediaStream[]; __sensing: { watches: number; listeners: number } };
    return { tracks: w.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length, ...w.__sensing };
  });

/** The zoom-12 tile of a point: this file's own sums. */
function tileAt(lng: number, lat: number): [number, number] {
  const n = 2 ** 12;
  const r = (lat * Math.PI) / 180;
  return [Math.floor(((lng + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)];
}

const asks = (page: Page) => page.evaluate(() => (window as unknown as { __asks: { camera: number; gps: number } }).__asks);

async function openCamera(page: Page) {
  await page.goto('/?pane=camera');
  await mapReady(page);
  await expect(page.getByTestId('camera-pane')).toBeVisible({ timeout: 30_000 });
}

/** A card's centre on the screen (x), or null when it is not shown. */
async function cardX(page: Page, rid: string) {
  return page.locator(`[data-camera-card="${rid}"]`).evaluate((el) => {
    if (getComputedStyle(el).visibility !== 'visible') return null;
    const r = el.getBoundingClientRect();
    return r.x + r.width / 2;
  });
}

test.describe('camera view', () => {
  phoneOnly();

  test('nothing is asked before the button; then cards stand at the works’ directions', async ({ page, context }) => {
    test.slow();
    await watchAsks(context);
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(HERE);
    await openCamera(page);
    await expect(page.getByTestId('camera-start')).toBeVisible();
    await page.waitForTimeout(1000);
    expect(await asks(page)).toEqual({ camera: 0, gps: 0 });

    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-phase', 'on');
    expect((await asks(page)).camera).toBe(1);
    // The fake camera's picture is playing in the pane.
    await expect.poll(() => page.getByTestId('camera-video').evaluate((v: HTMLVideoElement) => v.videoWidth > 0 && !v.paused)).toBe(true);

    const works = await nearWorks(page);
    expect(works.length).toBeGreaterThanOrEqual(4);
    // One to face, and one well off to its side.
    const target = works.find((w) => w.m > 100)!;
    const aside = works.find((w) => Math.abs(((w.b - target.b + 540) % 360) - 180) > 90)!;
    await face(page, target.b);
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-floating', 'true');
    // Facing it: its card stands in the middle (the arrow straight ahead); the other is not drawn.
    await expect.poll(() => cardX(page, target.rid), { timeout: 10_000 }).not.toBeNull();
    await expect.poll(async () => Math.abs((await cardX(page, target.rid))! - 180)).toBeLessThan(14);
    expect(await cardX(page, aside.rid)).toBeNull();
    const card = page.locator(`[data-camera-card="${target.rid}"]`);
    await expect(card).toContainText(/প্রায় .*মিটার|খুব কাছে/);
    // 10° to the right of it: the card moves left by about f·tan(10°).
    const x0 = (await cardX(page, target.rid))!;
    await face(page, (target.b + 10) % 360);
    await expect.poll(async () => x0 - ((await cardX(page, target.rid)) ?? 0)).toBeGreaterThan(30);
    // The low-pass filter settles on the new heading: the card's arrow says 10° to the left.
    await expect.poll(async () => Math.abs(Number(await card.getAttribute('data-rel')) + 10)).toBeLessThan(0.5);
    // Turned to the other work: now it is in the middle, the first one gone or at the side.
    await face(page, aside.b);
    await expect.poll(async () => Math.abs(((await cardX(page, aside.rid)) ?? 999) - 180), { timeout: 10_000 }).toBeLessThan(14);
    // Works out of view gather at the edges as counts.
    const edges = (await page.getByTestId('camera-edge-left').textContent()) + ' ' + (await page.getByTestId('camera-edge-right').textContent());
    expect(edges).toMatch(/[০-৯]+টি/);
    // At most six cards at once, and none overlap.
    const boxes = await page.locator('[data-camera-card]').evaluateAll((els) =>
      els.filter((el) => getComputedStyle(el).visibility === 'visible').map((el) => el.getBoundingClientRect().toJSON() as DOMRect),
    );
    expect(boxes.length).toBeLessThanOrEqual(6);
    for (const a of boxes)
      for (const b of boxes) if (a !== b) expect(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y).toBe(false);

    // The tray: the union's works without a known site are counted, never placed.
    await expect(page.getByTestId('camera-tray')).toContainText(/আশেপাশে .+: (?:[০-৯]+টি কাজ, সঠিক জায়গা প্রকাশিত নয়|জায়গা অজানা)/);
    // A card opens the work's story.
    await page.locator(`[data-camera-card="${aside.rid}"] a`).click();
    await expect(page).toHaveURL(new RegExp(`/s/${aside.rid}$`));
  });

  test('what leaves the phone: tiles at zoom 12 only, no position, no picture', async ({ page, context }) => {
    test.slow();
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(HERE);
    await openCamera(page);
    const seen: Request[] = [];
    page.on('request', (r) => seen.push(r));
    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-phase', 'on');
    await face(page, 0);
    await expect(page.getByTestId('camera-tray')).toBeVisible({ timeout: 30_000 });
    // Walk 300 m north: more of the same, nothing finer.
    await context.setGeolocation({ ...HERE, latitude: HERE.latitude + 0.0027 });
    await page.waitForTimeout(2500);
    const urls = seen.map((r) => r.url());
    const cards = urls.filter((u) => u.includes('/api/tiles/cards/'));
    expect(cards.length).toBeGreaterThan(0);
    // Always the nine tiles around the one the phone is in, never a choice that tells where in it
    // the phone stands (X2 check: the one to four a kilometre reached into told a 1 km band).
    const block = (lng: number, lat: number) => {
      const [x, y] = tileAt(lng, lat);
      return [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => `${x + dx}/${y + dy}`));
    };
    const allowed = new Set([...block(HERE.longitude, HERE.latitude), ...block(HERE.longitude, HERE.latitude + 0.0027)]);
    const asked = new Set(cards.map((u) => u.match(/\/cards\/12\/(\d+\/\d+)/)![1]));
    // The road tiles are the capture flow's: none before the shutter.
    expect(urls.filter((u) => u.includes('/api/roads/'))).toEqual([]);
    expect([...asked].filter((t) => !allowed.has(t))).toEqual([]);
    for (const t of block(HERE.longitude, HERE.latitude)) expect(asked.has(t), t).toBe(true);
    for (const u of urls) {
      // No coordinate of the visitor (to 3 decimals, ~100 m) in any address.
      expect(u).not.toMatch(/89\.32\d|25\.00[0-4]/);
      const tile = u.match(/\/api\/tiles\/(\w+)\/(\d+)\//);
      if (tile?.[1] === 'cards') expect(Number(tile[2])).toBe(12);
    }
    // Nothing sent by the camera: no POST, no body.
    expect(seen.filter((r) => r.method() !== 'GET' || r.postData())).toEqual([]);
  });

  test('leaving the pane stops the camera; coming back starts it again without the card', async ({ page, context }) => {
    await watchAsks(context);
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(HERE);
    await openCamera(page);
    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-phase', 'on');
    await page.getByTestId('camera-map').click();
    await expect(page.getByTestId('pane-camera')).toBeHidden();
    const live = () => page.evaluate(() => (window as unknown as { __streams: MediaStream[] }).__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length);
    await expect.poll(live).toBe(0);
    await page.getByTestId('rail-camera').click();
    await expect(page.getByTestId('camera-start')).toHaveCount(0);
    await expect.poll(live).toBe(1);
    expect((await asks(page)).camera).toBe(2);
  });

  test('a story opened from a card stops the camera, the GPS and the compass; Back starts them again', async ({ page, context }) => {
    test.slow();
    await watchAsks(context);
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(HERE);
    await openCamera(page);
    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-phase', 'on');
    const works = await nearWorks(page);
    const target = works.find((w) => w.m > 100)!;
    await face(page, target.b);
    await expect.poll(() => cardX(page, target.rid), { timeout: 10_000 }).not.toBeNull();
    expect(await sensing(page)).toEqual({ tracks: 1, watches: 1, listeners: 1 });
    await page.locator(`[data-camera-card="${target.rid}"] a`).click();
    await expect(page).toHaveURL(new RegExp(`/s/${target.rid}$`));
    // The pane is still the chosen one under the story, but nothing of it runs.
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('camera-pane')).not.toHaveAttribute('data-running', /./);
    await expect.poll(() => sensing(page)).toEqual({ tracks: 0, watches: 0, listeners: 0 });
    await page.goBack();
    await expect(page).toHaveURL(/[?&]pane=camera/);
    await expect(page.getByTestId('camera-start')).toHaveCount(0);
    await expect.poll(() => sensing(page), { timeout: 10_000 }).toEqual({ tracks: 1, watches: 1, listeners: 1 });
    expect((await asks(page)).camera).toBe(2);
  });

  test('every work in reach is a card, an edge count or a "more here" count; the work faced always has its card', async ({ page, context }, testInfo) => {
    test.slow();
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(HERE);
    await openCamera(page);
    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-phase', 'on');
    const works = await nearWorks(page);
    const counted = () =>
      page.getByTestId('camera-pane').evaluate((el) => {
        const n = (side: string) => Number(el.querySelector<HTMLElement>(`[data-camera-edge="${side}"]`)?.dataset.n ?? 0);
        const cards = [...el.querySelectorAll<HTMLElement>('[data-camera-card]')];
        const shown = cards.filter((c) => getComputedStyle(c).visibility === 'visible');
        return {
          all: cards.length,
          sum: shown.length + n('left') + n('right') + n('here'),
          centred: shown.some((c) => Math.abs(Number(c.dataset.rel)) <= 8),
        };
      });
    // Headings where a "more here" count was seen (perhaps mid-turn: the cards follow a low-pass of the heading).
    const hereAt: number[] = [];
    for (const heading of [10, 0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]) {
      await face(page, heading);
      await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-floating', 'true');
      await expect.poll(async () => { const c = await counted(); return c.all > 0 && c.sum === c.all; }, { timeout: 10_000, message: `heading ${heading}` }).toBe(true);
      // A work within 7° of straight ahead (this file's sums): some card near the middle is shown.
      if (works.some((w) => Math.abs(((w.b - heading + 540) % 360) - 180) <= 7))
        await expect.poll(async () => (await counted()).centred, { timeout: 5_000, message: `heading ${heading}` }).toBe(true);
      if (heading === 10) await page.screenshot({ path: `${SCREENSHOTS}/x2-camera-crowded-${testInfo.project.name}.png` });
      if (await page.getByTestId('camera-edge-here').isVisible()) hereAt.push(heading);
    }
    // Where some had no room: the count opens the list.
    // Read only once the cards have caught up with the heading: straight after face() the count is still
    // the one drawn for the heading before, and clicking it there waits for a button that never shows.
    if (hereAt.length) {
      let shownAt: number | null = null;
      for (const heading of hereAt) {
        await face(page, heading);
        await page.waitForTimeout(1_000);
        await expect.poll(() => hereSettled(page), { timeout: 5_000, message: `heading ${heading}: the cards do not settle` }).not.toBe('moving');
        if ((await hereSettled(page)) === 'shown') {
          shownAt = heading;
          break;
        }
      }
      expect(shownAt, `"more here" count seen while turning at heading(s) ${hereAt.join(', ')}, but not shown once settled at any of them`).not.toBeNull();
      await page.getByTestId('camera-edge-here').click();
      await expect(page.getByTestId('camera-list-item').first()).toBeVisible();
    }
  });

  test('the tray counts the union’s works with no exact site, and its "List" opens that union on the map', async ({ page, context }, testInfo) => {
    // Tetuljhora union (Savar): works now, none of them with a pin or a road line near this point
    // (the live map's walk, docs/handoff/24-x1-live-map.md).
    await context.grantPermissions(SENSORS);
    await context.setGeolocation({ longitude: 90.2828, latitude: 23.7784, accuracy: 10 });
    await openCamera(page);
    await page.getByTestId('camera-start-button').click();
    await face(page, 0);
    const tray = page.getByTestId('camera-tray');
    await expect(tray).toContainText(/^আশেপাশে .+ ইউনিয়নে: [০-৯]+টি কাজ, সঠিক জায়গা প্রকাশিত নয়/, { timeout: 30_000 });
    expect(((await tray.textContent()) ?? '').normalize('NFC')).toContain('তেঁতুলঝোড়া ইউনিয়নে'.normalize('NFC'));
    await page.screenshot({ path: `${SCREENSHOTS}/x2-camera-tray-${testInfo.project.name}.png` });
    await page.getByTestId('camera-tray-list').click();
    await expect(page.getByTestId('pane-camera')).toBeHidden();
    await expect(page).toHaveURL(/[?&]place=UN-3369(&|$)/);
    await expect(page).not.toHaveURL(/pane=camera/);
    await expect(page.getByTestId('shell')).toHaveAttribute('data-sheet-stop', 'half');
  });

  test('camera refused: how to allow it, and the works near you as a list', async ({ page, context }) => {
    await watchAsks(context, { refuse: true });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(HERE);
    await openCamera(page);
    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-phase', 'refused');
    await expect(page.getByTestId('camera-refused')).toContainText('ক্যামেরা চালু করা যায়নি');
    const items = page.getByTestId('camera-list-item');
    await expect(items.first()).toBeVisible({ timeout: 30_000 });
    const works = await nearWorks(page);
    // The list fills as the squares around arrive: on a slow server the nearest work is not in the first of them.
    await expect(items.first()).toHaveAttribute('data-record-id', works[0].rid);
    // Distances only (no arrow), said as "about".
    await expect(items.first().getByTestId('camera-distance')).toHaveText(/^(প্রায় [০-৯]+ মিটার|খুব কাছে)$/);
    await expect(page.locator('[data-camera-card]')).toHaveCount(0);
  });

  test('no compass: a list, and why', async ({ page, context }) => {
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(HERE);
    await openCamera(page);
    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-reason')).toHaveAttribute('data-reason', 'compass', { timeout: 10_000 });
    await expect(page.getByTestId('camera-list-item').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-camera-card]')).toHaveCount(0);
  });

  test('a poor compass: the calibration hint and a list; a rough position: a list', async ({ page, context }) => {
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(HERE);
    await openCamera(page);
    await page.getByTestId('camera-start-button').click();
    await iphoneCompass(page, 20, 40);
    await expect(page.getByTestId('camera-calibrate')).toContainText('৮ আঁকার মতো');
    await expect(page.getByTestId('camera-reason')).toHaveAttribute('data-reason', 'poorCompass');
    await iphoneCompass(page, 20, 12);
    await expect(page.getByTestId('camera-calibrate')).toHaveCount(0);
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-floating', 'true');
    // A work within 300 m: the shutter offers it while the position is good...
    await expect(page.getByTestId('camera-shutter')).toHaveAttribute('data-record-id', /./, { timeout: 30_000 });
    await context.setGeolocation({ ...HERE, accuracy: 120 });
    await expect(page.getByTestId('camera-reason')).toHaveAttribute('data-reason', 'gps');
    await expect(page.getByTestId('camera-reason')).toContainText('মোটামুটি');
    // ...and not on a rough one: which work it is cannot be told, but the photo can still be taken.
    await expect(page.getByTestId('camera-shutter')).not.toHaveAttribute('data-record-id', /./);
    await expect(page.getByTestId('camera-shutter')).toBeEnabled();
    await expect(page.getByTestId('camera-shutter')).toHaveAccessibleName('ছবি তুলুন');
    await expect(page.getByTestId('camera-shutter')).toHaveAccessibleDescription(/মোটামুটি/);
  });

  test('the shutter: a still of the video opens the capture flow; nothing leaves before “পাঠান”; closing goes back to the camera', async ({ page, context }) => {
    test.slow();
    await watchAsks(context);
    await context.grantPermissions(SENSORS);
    await context.setGeolocation(HERE);
    await openCamera(page);
    const seen: Request[] = [];
    page.on('request', (r) => seen.push(r));
    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-phase', 'on');
    await face(page, 0);
    const shutter = page.getByTestId('camera-shutter');
    const video = page.getByTestId('camera-video');
    await expect(shutter).toHaveAttribute('data-record-id', /./, { timeout: 30_000 });
    const rid = (await shutter.getAttribute('data-record-id'))!;
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
    await expect.poll(() => sensing(page)).toEqual({ tracks: 1, watches: 1, listeners: 1 });
    await shutter.click();

    // The flow, over the camera, with the still: a picture the video's own size (under 2048 px here).
    const flow = page.getByTestId('camera-capture');
    await expect(flow.getByTestId('capture-flow')).toBeVisible({ timeout: 30_000 });
    const still = await flow.getByTestId('capture-preview').evaluate(async (img: HTMLImageElement) => (await img.decode(), [img.naturalWidth, img.naturalHeight]));
    expect(still).toEqual(await video.evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight]));
    // The nearest work within 300 m is the one chosen first.
    await expect(flow.getByTestId('capture-chosen')).toHaveAttribute('data-rid', rid, { timeout: 30_000 });
    // The send bar sits on the dialog's bottom edge once the near list is in: nothing of the flow
    // shows below it (measured after the list loads; before that the flow is shorter than the screen).
    await expect.poll(() => flow.evaluate((el) => Math.abs(el.getBoundingClientRect().bottom - el.querySelector('[data-testid="capture-send"]')!.parentElement!.getBoundingClientRect().bottom)), { timeout: 10_000 }).toBeLessThan(1);
    // The picture stands still, the GPS and the compass rest; the camera itself stays open.
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await expect.poll(() => sensing(page)).toEqual({ tracks: 1, watches: 0, listeners: 0 });

    // Nothing has left the phone: no POST, no body, no coordinate in an address; only tile numbers at zoom 12.
    const urls = seen.map((r) => r.url());
    for (const u of urls) expect(u).not.toMatch(/89\.32\d|25\.00[0-4]/);
    expect(seen.filter((r) => r.method() !== 'GET' || r.postData())).toEqual([]);
    const [x, y] = tileAt(HERE.longitude, HERE.latitude);
    const near = urls.filter((u) => u.includes('/api/near/')).map((u) => u.match(/\/api\/near\/(\d+)\/(\d+)\/(\d+)/)!.slice(1).map(Number));
    expect(near.length).toBeGreaterThan(0);
    for (const [z, nx, ny] of near) expect(z === 12 && Math.abs(nx - x) <= 1 && Math.abs(ny - y) <= 1, `${z}/${nx}/${ny}`).toBe(true);
    // The LGED road tiles likewise: the same nine, by number; which road the phone is on is worked out on it.
    const roads = urls.filter((u) => u.includes('/api/roads/')).map((u) => u.match(/\/api\/roads\/(\d+)\/(\d+)\/(\d+)$/)!.slice(1).map(Number));
    expect(new Set(roads.map((t) => t.join('/'))).size).toBe(9);
    for (const [z, rx, ry] of roads) expect(z === 12 && Math.abs(rx - x) <= 1 && Math.abs(ry - y) <= 1, `${z}/${rx}/${ry}`).toBe(true);

    // Back: the live camera again, the sensors running, the shutter focused.
    await flow.getByRole('button', { name: 'ফিরে যান' }).click();
    await expect(flow).toHaveCount(0);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
    await expect.poll(() => sensing(page), { timeout: 10_000 }).toEqual({ tracks: 1, watches: 1, listeners: 1 });
    await expect(shutter).toBeFocused();
    expect((await asks(page)).camera).toBe(1);
  });

  test('the shutter on a rough position: the flow opens without the position (search, no “Pin it here”)', async ({ page, context }) => {
    test.slow();
    await context.grantPermissions(SENSORS);
    await context.setGeolocation({ ...HERE, accuracy: 120 });
    await openCamera(page);
    const seen: Request[] = [];
    page.on('request', (r) => seen.push(r));
    await page.getByTestId('camera-start-button').click();
    await expect(page.getByTestId('camera-pane')).toHaveAttribute('data-phase', 'on');
    await expect(page.getByTestId('camera-reason')).toHaveAttribute('data-reason', 'gps', { timeout: 30_000 });
    await expect.poll(() => page.getByTestId('camera-video').evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
    await page.getByTestId('camera-shutter').click();
    const flow = page.getByTestId('camera-capture');
    await expect(flow.getByTestId('capture-preview')).toBeVisible({ timeout: 30_000 });
    await expect(flow.getByTestId('capture-search')).toBeVisible();
    await expect(flow.getByTestId('capture-chosen')).toHaveCount(0);
    await expect(flow.getByTestId('capture-candidates')).toHaveCount(0);
    expect(seen.filter((r) => r.url().includes('/api/near/'))).toEqual([]);
    // No road tiles either: a rough position cannot tell one road from the next.
    expect(seen.filter((r) => r.url().includes('/api/roads/'))).toEqual([]);
    await expect(flow.getByTestId('capture-road')).toHaveCount(0);
    expect(seen.filter((r) => r.method() !== 'GET' || r.postData())).toEqual([]);
  });

  for (const lang of ['bn', 'en'] as const) {
    test(`screenshots at 360×740 (${lang})`, async ({ page, context }) => {
      test.slow();
      await context.grantPermissions(SENSORS);
      await context.setGeolocation(HERE);
      await page.goto(`/?pane=camera${lang === 'en' ? '&lang=en' : ''}`);
      await mapReady(page);
      await expect(page.getByTestId('camera-start')).toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: `${SCREENSHOTS}/x2-camera-start-${lang}.png` });
      await page.getByTestId('camera-start-button').click();
      const works = await nearWorks(page);
      await face(page, works.find((w) => w.m > 100)!.b);
      await expect(page.getByTestId('camera-tray')).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('[data-camera-card]').first()).toBeAttached();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${SCREENSHOTS}/x2-camera-cards-${lang}.png` });
      await page.getByTestId('camera-help').click();
      await page.screenshot({ path: `${SCREENSHOTS}/x2-camera-help-${lang}.png` });
      await page.getByTestId('camera-help-close').click();
      await page.getByTestId('camera-toggle').click();
      await expect(page.getByTestId('camera-list-item').first()).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOTS}/x2-camera-list-${lang}.png` });
    });
  }
});
