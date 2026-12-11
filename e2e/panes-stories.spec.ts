import type { Page } from '@playwright/test';
import { expect, mapReady, SCREENSHOTS, test } from './fixtures';

// Round 2, X3: the three panes (stories ← map → camera) and stories (docs/DESIGN.md "The three
// panes", "Stories"; src/components/shell/Panes.tsx, src/components/story). The camera pane is a
// placeholder until X2.

const PLACE = 'U-166'; // Kapasia upazila: open tenders and works under way
const W = 360;

const phoneOnly = () => test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'the panes are a phone’s');
const wideOnly = () => test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'wide screens have no panes');

/** The panes' code loads after the page has started; until then the rail is plain links. */
async function panesReady(page: Page) {
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
}

async function openMap(page: Page, query = `?place=${PLACE}`) {
  await page.goto(`/${query}`);
  await mapReady(page);
  await panesReady(page);
}

const nfc = (s: string | null | undefined) => (s ?? '').normalize('NFC');
const paneOf = (page: Page) => page.getByTestId('panes').getAttribute('data-pane');

/** A finger moving across the screen (Chromium's touch events, which give pointer events as on a phone). */
async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, id: 1 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function storiesReady(page: Page) {
  await expect(page.getByTestId('stories-pane')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

/** Opens the first work of the stories pane as a story. */
async function openFirstStory(page: Page) {
  await page.getByTestId('rail-stories').click();
  await storiesReady(page);
  const first = page.getByTestId('story-card').first();
  const rid = await first.getAttribute('data-record-id');
  await first.locator('a').click();
  const story = page.getByTestId('story-view');
  await expect(story).toBeVisible({ timeout: 30_000 });
  return { rid: rid!, story };
}

test.describe('the three panes', () => {
  phoneOnly();

  test('the rail is links in the HTML; a tap moves between panes, one history entry, Back returns to the map', async ({ page }) => {
    await page.goto(`/?place=${PLACE}`);
    // Before any script: plain links that keep the map's own choices.
    await expect(page.getByTestId('rail-stories')).toHaveAttribute('href', `/?place=${PLACE}&pane=stories`);
    await expect(page.getByTestId('rail-camera')).toHaveAttribute('href', `/?place=${PLACE}&pane=camera`);
    await expect(page.getByTestId('rail-map')).toHaveAttribute('aria-selected', 'true');
    await mapReady(page);
    await panesReady(page);

    await page.getByTestId('rail-stories').click();
    await expect(page).toHaveURL(new RegExp(`\\?place=${PLACE}&pane=stories$`));
    await expect.poll(() => paneOf(page)).toBe('stories');
    await expect(page.getByTestId('pane-stories')).toBeVisible();
    await expect(page.getByTestId('rail-stories')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('rail-map')).toHaveAttribute('aria-selected', 'false');
    await storiesReady(page);
    expect(nfc(await page.getByTestId('stories-heading').textContent())).toBe(nfc('কাপাসিয়া উপজেলায় সরকারি কাজ'));

    // From one side pane to the other: the same entry, so Back still goes to the map.
    await page.getByTestId('rail-camera').click();
    await expect(page).toHaveURL(new RegExp(`pane=camera$`));
    await expect.poll(() => paneOf(page)).toBe('camera');
    await expect(page.getByTestId('camera-pane')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/\\?place=${PLACE}$`));
    await expect.poll(() => paneOf(page)).toBe('map');
    await expect(page.getByTestId('pane-camera')).toBeHidden();
    await expect(page.getByTestId('sheet')).toBeVisible();

    // The camera placeholder offers today's list: the map with its sheet at half.
    await page.getByTestId('rail-camera').click();
    await expect.poll(() => paneOf(page)).toBe('camera');
    await page.getByTestId('camera-list').click();
    await expect.poll(() => paneOf(page)).toBe('map');
    await expect(page).toHaveURL(new RegExp(`/\\?place=${PLACE}$`));
    await expect(page.getByTestId('shell')).toHaveAttribute('data-sheet-stop', 'half');
  });

  test('an address with a pane opens on it; leaving goes to the map’s own address', async ({ page }) => {
    await openMap(page, `?place=${PLACE}&pane=stories`);
    await expect.poll(() => paneOf(page)).toBe('stories');
    await storiesReady(page);
    // The map under it is out of the keyboard's reach.
    expect(await page.getByTestId('sheet').evaluate((el) => (el as HTMLElement).inert)).toBe(true);
    await page.getByTestId('stories-back').click();
    await expect.poll(() => paneOf(page)).toBe('map');
    await expect(page).toHaveURL(new RegExp(`/\\?place=${PLACE}$`));
    expect(await page.getByTestId('sheet').evaluate((el) => (el as HTMLElement).inert)).toBe(false);
  });

  test('a swipe on the rail or the sheet’s handle moves between panes, following the finger; a swipe on the map pans the map', async ({ page }) => {
    await openMap(page);
    const rail = (await page.getByTestId('pane-rail').boundingBox())!;
    const y = rail.y + rail.height / 2;

    // Rightwards on the rail brings in the pane on the left, sliding with the finger.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 60, y, id: 1 }] });
    for (let i = 1; i <= 6; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 60 + i * 20, y, id: 1 }] });
      await page.waitForTimeout(16);
    }
    const midway = await page.getByTestId('pane-stories').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
    expect(midway).toBeGreaterThan(-W + 100);
    expect(midway).toBeLessThan(-W + 140);
    for (let i = 7; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 60 + i * 20, y, id: 1 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await expect.poll(() => paneOf(page)).toBe('stories');
    await expect(page).toHaveURL(/pane=stories$/);

    // Leftwards on the list itself takes it away again.
    await storiesReady(page);
    await swipe(page, { x: 300, y: 400 }, { x: 60, y: 405 });
    await expect.poll(() => paneOf(page)).toBe('map');
    await expect(page).toHaveURL(new RegExp(`/\\?place=${PLACE}$`));

    // Leftwards from the sheet's handle: the camera; the sheet itself does not move.
    const stop = await page.getByTestId('shell').getAttribute('data-sheet-stop');
    const handle = (await page.getByTestId('sheet-handle').boundingBox())!;
    await swipe(page, { x: 300, y: handle.y + 12 }, { x: 80, y: handle.y + 16 });
    await expect.poll(() => paneOf(page)).toBe('camera');
    await expect(page.getByTestId('shell')).toHaveAttribute('data-sheet-stop', stop!);
    await page.goBack();
    await expect.poll(() => paneOf(page)).toBe('map');

    // A short movement on the rail stays where it is.
    await swipe(page, { x: 100, y }, { x: 150, y }, 4);
    await page.waitForTimeout(400);
    expect(await paneOf(page)).toBe('map');

    // The same movement on the map pans the map, and no pane comes.
    const before = await page.evaluate(() => window.__deshmap!.getMap().getCenter().toArray());
    await swipe(page, { x: 80, y: 250 }, { x: 300, y: 255 });
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => window.__deshmap!.getMap().getCenter().toArray());
    expect(Math.abs(after[0] - before[0])).toBeGreaterThan(0.001);
    expect(await paneOf(page)).toBe('map');
  });

  test('a tap on the rail slides the pane in (~280 ms spring); nothing listens at the screen’s edges', async ({ page }) => {
    await openMap(page);
    // Frames of the stories pane's position while it comes in.
    const run = await page.evaluate(async () => {
      const pane = document.querySelector<HTMLElement>('[data-side="stories"]')!;
      document.querySelector<HTMLElement>('[data-testid="rail-stories"]')!.click();
      // The spring starts at once from where the pane rests (an inline transform, one screen left)…
      const start = pane.style.transform;
      const seen: number[] = [];
      const t0 = performance.now();
      // …and draws until it rests (no inline transform left), or 2 s on a busy machine.
      while (performance.now() - t0 < 2000) {
        await new Promise((r) => requestAnimationFrame(r));
        seen.push(new DOMMatrixReadOnly(getComputedStyle(pane).transform).m41);
        if (!pane.style.transform) break;
      }
      return { start, seen };
    });
    expect(run.start).toBe('translateX(-360px)');
    // On a loaded test machine frames can be too far apart to catch one in between; when one is
    // caught it must lie between the two rests.
    test.info().annotations.push({ type: 'frames', description: run.seen.map(Math.round).join(',') });
    expect(run.seen.every((x) => x <= 0 && x >= -360)).toBe(true);
    expect(run.seen.at(-1)).toBe(0);
    await page.getByTestId('stories-back').click();
    await expect.poll(() => paneOf(page)).toBe('map');
    // A sideways move that starts at the left edge over the map (the phone's own back gesture) is the map's.
    await swipe(page, { x: 4, y: 300 }, { x: 250, y: 300 });
    await page.waitForTimeout(400);
    expect(await paneOf(page)).toBe('map');
  });

  test('keyboard: the rail is a tab list (arrows), Ctrl+arrows move between panes, Esc goes back to the map', async ({ page }) => {
    await openMap(page);
    await page.getByTestId('rail-map').focus();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => paneOf(page)).toBe('stories');
    await expect(page.getByTestId('rail-stories')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => paneOf(page)).toBe('map');
    await page.keyboard.press('End');
    await expect.poll(() => paneOf(page)).toBe('camera');
    await page.keyboard.press('Escape');
    await expect.poll(() => paneOf(page)).toBe('map');
    await page.locator('body').focus();
    await page.keyboard.press('Control+ArrowLeft');
    await expect.poll(() => paneOf(page)).toBe('stories');
    await page.keyboard.press('Control+ArrowRight');
    await expect.poll(() => paneOf(page)).toBe('map');
  });

  test('reduced motion: the panes change by a 120 ms crossfade, nothing slides', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openMap(page);
    const frames = await page.evaluate(async () => {
      const pane = document.querySelector<HTMLElement>('[data-side="stories"]')!;
      document.querySelector<HTMLElement>('[data-testid="rail-stories"]')!.click();
      const seen: { x: number; o: number }[] = [];
      const t0 = performance.now();
      while (performance.now() - t0 < 400) {
        await new Promise((r) => requestAnimationFrame(r));
        const cs = getComputedStyle(pane);
        seen.push({ x: new DOMMatrixReadOnly(cs.transform).m41, o: Number(cs.opacity) });
      }
      return { seen, transition: getComputedStyle(pane).transitionDuration };
    });
    expect(frames.seen.every((f) => f.x === 0)).toBe(true);
    expect(frames.seen.at(-1)!.o).toBe(1);
    expect(frames.transition).toContain('0.12s');
    // A swipe does not follow the finger either; on release the pane changes.
    await page.getByTestId('stories-back').click();
    await expect.poll(() => paneOf(page)).toBe('map');
    const rail = (await page.getByTestId('pane-rail').boundingBox())!;
    await swipe(page, { x: 300, y: rail.y + 20 }, { x: 60, y: rail.y + 22 });
    await expect.poll(() => paneOf(page)).toBe('camera');
  });
});

test.describe('stories', () => {
  phoneOnly();

  test('a story is tapped through: tap zones, buttons, keys, the next work, and Back returns to the list where it was', async ({ page }) => {
    test.slow();
    await openMap(page);
    const { rid, story } = await openFirstStory(page);
    await expect(page).toHaveURL(new RegExp(`/s/${rid}$`));
    await expect(story).toHaveAttribute('data-record-id', rid);
    await expect(story).toHaveAttribute('data-index', '0');
    await expect(story).toHaveAttribute('data-part', 'what');
    const parts = await page.getByTestId('story-marks').locator('li').count();
    expect(parts).toBeGreaterThanOrEqual(5);
    // Only the current part is shown and read.
    await expect(page.locator('[data-story-part]:visible')).toHaveCount(1);
    await expect(page.getByTestId('story-headline')).toBeVisible();

    // No timer: nothing moves by itself.
    await page.waitForTimeout(2500);
    await expect(story).toHaveAttribute('data-index', '0');

    const stage = page.getByTestId('story-stage');
    const box = (await stage.boundingBox())!;
    // The right two thirds: on; the left third: back.
    await page.touchscreen.tap(box.x + box.width * 0.8, box.y + 60);
    await expect(story).toHaveAttribute('data-part', 'money');
    await page.touchscreen.tap(box.x + box.width * 0.15, box.y + 60);
    await expect(story).toHaveAttribute('data-part', 'what');
    // The buttons and the keys do the same.
    await page.getByTestId('story-next').click();
    await expect(story).toHaveAttribute('data-part', 'money');
    await page.keyboard.press('ArrowRight');
    await expect(story).toHaveAttribute('data-part', 'timeline');
    await page.keyboard.press('ArrowLeft');
    await expect(story).toHaveAttribute('data-part', 'money');
    await expect(page.locator('[data-story-part="money"]')).toHaveAccessibleName(/টাকা/);

    // Past the last part: the next work of the list, from its first part.
    for (let i = 1; i < parts; i++) await page.getByTestId('story-next').click();
    await expect(story).toHaveAttribute('data-index', String(parts - 1));
    await expect(page.getByTestId('story-next')).toContainText('পরের কাজ');
    await page.getByTestId('story-next').click();
    await expect(page.getByTestId('story-view')).not.toHaveAttribute('data-record-id', rid);
    await expect(page.getByTestId('story-view')).toHaveAttribute('data-index', '0');

    // Back (the phone's, or the close button) returns to the list, not to the first work.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/\\?place=${PLACE}&pane=stories$`));
    await expect(page.getByTestId('story-view')).toHaveCount(0);
    await expect.poll(() => paneOf(page)).toBe('stories');
    await expect(page.getByTestId('stories-pane')).toBeVisible();
  });

  test('swipes on a story: sideways another work, down closes, up opens the full page', async ({ page }) => {
    test.slow();
    await openMap(page);
    const { rid } = await openFirstStory(page);
    const box = (await page.getByTestId('story-stage').boundingBox())!;
    const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await swipe(page, { x: mid.x + 120, y: mid.y }, { x: mid.x - 120, y: mid.y + 6 });
    await expect(page.getByTestId('story-view')).not.toHaveAttribute('data-record-id', rid, { timeout: 30_000 });
    await page.waitForTimeout(500); // the work's slide has ended
    await swipe(page, { x: mid.x - 120, y: mid.y }, { x: mid.x + 120, y: mid.y + 6 });
    await expect(page.getByTestId('story-view')).toHaveAttribute('data-record-id', rid, { timeout: 30_000 });
    await page.waitForTimeout(500);
    // Down: closed, back to the list.
    await page.getByTestId('story-next').click(); // the money: a part that does not scroll
    await swipe(page, { x: mid.x, y: box.y + 40 }, { x: mid.x + 4, y: box.y + 260 });
    await expect(page.getByTestId('story-view')).toHaveCount(0);
    await expect.poll(() => paneOf(page)).toBe('stories');
    // Up: the work's full page.
    await page.getByTestId('story-card').first().locator('a').click();
    await expect(page.getByTestId('story-view')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('story-next').click();
    await swipe(page, { x: mid.x, y: box.y + 300 }, { x: mid.x + 4, y: box.y + 60 });
    await expect(page).toHaveURL(new RegExp(`/w/${rid}$`), { timeout: 30_000 });
    await expect(page.getByTestId('work-page')).toBeVisible();
    await expect(page.getByTestId('story-view')).toHaveCount(0);
  });

  test('the next work comes in by a view transition of its own type (the slide)', async ({ page, context }) => {
    test.slow();
    await context.addInitScript(() => {
      const w = window as unknown as { __vt: unknown[] };
      w.__vt = [];
      const start = document.startViewTransition?.bind(document);
      if (!start) return;
      document.startViewTransition = ((arg: unknown) => {
        w.__vt.push(typeof arg === 'object' && arg && 'types' in arg ? [...((arg as { types: Iterable<string> }).types ?? [])] : 'plain');
        return start(arg as Parameters<typeof start>[0]);
      }) as typeof document.startViewTransition;
    });
    await openMap(page);
    const { rid } = await openFirstStory(page);
    await page.waitForTimeout(400);
    await page.evaluate(() => ((window as unknown as { __vt: unknown[] }).__vt.length = 0));
    const parts = await page.getByTestId('story-marks').locator('li').count();
    for (let i = 0; i < parts; i++) await page.getByTestId('story-next').click();
    await expect(page.getByTestId('story-view')).not.toHaveAttribute('data-record-id', rid, { timeout: 30_000 });
    await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as { __vt: unknown[] }).__vt))).toContain('story-next');
  });

  test('reduced motion: a part changes by the 120 ms fade', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openMap(page);
    await openFirstStory(page);
    await page.getByTestId('story-next').click();
    const duration = await page.locator('[data-story-part][data-current]').evaluate((el) => getComputedStyle(el).animationDuration);
    expect(duration).toBe('0.12s');
  });

  test('a story from a link is a page of its own: Close goes to the map at the work’s place; an unknown work is 404', async ({ page }) => {
    const res = await page.request.get(`/api/stories?place=${PLACE}`);
    expect(res.ok()).toBe(true);
    const feed = (await res.json()) as { sections: { items: { recordId: string }[] }[] };
    const rid = feed.sections.flatMap((s) => s.items)[0].recordId;
    await page.goto(`/s/${rid}`);
    const story = page.getByTestId('story-view');
    await expect(story).toBeVisible();
    await expect(story).toHaveClass(/dm-story-page/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByTestId('story-close').click();
    await expect(page).toHaveURL(/\/\?place=/);
    await expect(page.getByTestId('shell')).toBeVisible();

    const missing = await page.request.get('/s/C-999999999');
    expect(missing.status()).toBe(404);
  });
});

test.describe('wide screens', () => {
  wideOnly();

  test('no rail; an address with the stories opens them as a dialog over the map, Esc closes', async ({ page }) => {
    await page.goto('/');
    await mapReady(page);
    await expect(page.getByTestId('pane-rail')).toBeHidden();
    await page.goto(`/?place=${PLACE}&pane=stories`);
    await mapReady(page);
    await panesReady(page);
    await storiesReady(page);
    const box = (await page.getByTestId('pane-stories').boundingBox())!;
    expect(box.width).toBeLessThan(1000);
    await page.screenshot({ path: `${SCREENSHOTS}/x3-desktop-stories.png` });
    await page.getByTestId('story-card').first().locator('a').click();
    await expect(page.getByTestId('story-view')).toBeVisible({ timeout: 30_000 });
    const story = (await page.getByTestId('story-view').boundingBox())!;
    expect(story.width).toBeLessThanOrEqual(520);
    await page.screenshot({ path: `${SCREENSHOTS}/x3-desktop-story.png` });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('story-view')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect.poll(() => paneOf(page)).toBe('map');
    await expect(page).toHaveURL(new RegExp(`/\\?place=${PLACE}$`));
  });
});

test.describe('screenshots', () => {
  phoneOnly();
  for (const lang of ['bn', 'en'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${lang} ${theme}: map with the rail, stories, a story, the camera pane`, async ({ page }) => {
        test.slow();
        await page.emulateMedia({ colorScheme: theme });
        await openMap(page, `?place=${PLACE}${lang === 'en' ? '&lang=en' : ''}`);
        const shot = (name: string) => page.screenshot({ path: `${SCREENSHOTS}/x3-${name}-${lang}-${theme}.png` });
        await shot('map');
        await page.getByTestId('rail-stories').click();
        await storiesReady(page);
        await page.waitForTimeout(400);
        await shot('stories');
        await page.getByTestId('story-card').first().locator('a').click();
        await expect(page.getByTestId('story-view')).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(400);
        await shot('story-what');
        await page.getByTestId('story-next').click();
        await page.waitForTimeout(300);
        await shot('story-money');
        await page.getByTestId('story-next').click();
        await page.waitForTimeout(300);
        await shot('story-timeline');
        await page.getByTestId('story-next').click();
        await page.waitForTimeout(300);
        await shot('story-who');
        await page.getByTestId('story-close').click();
        await expect(page.getByTestId('story-view')).toHaveCount(0);
        await page.getByTestId('rail-camera').click();
        await expect(page.getByTestId('camera-pane')).toBeVisible();
        await page.waitForTimeout(400);
        await shot('camera');
      });
    }
  }
});
