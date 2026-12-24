import type { CDPSession, Page } from '@playwright/test';
import { expect, mapReady, OWN_PAGE, SCREENSHOTS, test } from './fixtures';

// Round 2, X3: the three panes (stories ← map → camera) and stories (docs/DESIGN.md "The three
// panes", "Stories"; src/components/shell/Panes.tsx, src/components/story). The camera view itself
// is tested in camera.spec.ts.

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

/**
 * A finger moving across the screen (Chromium's touch events, which give pointer events as on a phone).
 * `session`: a CDP session already open (detaching one resets the animations' playback rate).
 */
async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 12, session?: CDPSession) {
  const cdp = session ?? (await page.context().newCDPSession(page));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, id: 1 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  if (!session) await cdp.detach();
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

    // The camera's start card offers today's list: the map with its sheet at half.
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

  test('the rail is a tab list in a landmark; a pane reached by a swipe or a button inside the pane left behind takes the focus', async ({ page }) => {
    await openMap(page);
    await expect(page.locator('nav[aria-label] > [role="tablist"]')).toHaveCount(1);
    await expect(page.getByTestId('rail-stories')).toHaveAttribute('aria-controls', 'pane-stories');
    await expect(page.getByTestId('pane-stories')).toHaveAttribute('role', 'tabpanel');
    // The panels are inside a named region (a landmark).
    await expect(page.getByTestId('panes')).toHaveAttribute('role', 'region');
    const rail = (await page.getByTestId('pane-rail').boundingBox())!;
    const y = rail.y + rail.height / 2;
    await swipe(page, { x: 80, y }, { x: 300, y });
    await expect.poll(() => paneOf(page)).toBe('stories');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('pane-stories');
    // No ring round the whole pane after a finger's swipe (X3 second check: a stray green frame)…
    const ring = () => page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
    expect(await ring()).toBe('none');
    // …but after a key, the pane that takes the focus shows it.
    await page.keyboard.press('Control+ArrowRight');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('rail-tab-map');
    expect(await ring()).toBe('solid');
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press('Control+ArrowLeft');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('pane-stories');
    expect(await ring()).toBe('solid');
    await storiesReady(page);
    await page.getByTestId('stories-back').click();
    await expect.poll(() => paneOf(page)).toBe('map');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('rail-tab-map');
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

  test('swipes on a story: sideways another work, at once and while a story still comes in; down closes, up opens the full page', async ({ page }) => {
    test.slow();
    // Every pointerdown on the page, with whether a view transition ran then (the story is only a
    // picture then and the finger lands on <body>; such swipes were lost: X3 check).
    await page.addInitScript(() => {
      const w = window as unknown as { __pd: { target: string; vt: boolean }[] };
      w.__pd = [];
      document.addEventListener(
        'pointerdown',
        (e) => w.__pd.push({ target: (e.target as Element).tagName, vt: document.documentElement.matches(':active-view-transition') }),
        true,
      );
    });
    await openMap(page);
    const { rid } = await openFirstStory(page);
    const queue = await page.evaluate(() => JSON.parse(sessionStorage.getItem('deshmap.story.queue.v1') ?? '[]') as string[]);
    const at = queue.indexOf(rid);
    expect(queue.length, 'the list has three works after the first').toBeGreaterThan(at + 3);
    const story = page.getByTestId('story-view');
    const box = (await page.getByTestId('story-stage').boundingBox())!;
    const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const left = () => swipe(page, { x: mid.x + 120, y: mid.y }, { x: mid.x - 120, y: mid.y + 6 }, 6);
    const right = () => swipe(page, { x: mid.x - 120, y: mid.y }, { x: mid.x + 120, y: mid.y + 6 }, 6);

    // At once, while the story is still fading in: the next work.
    await left();
    await expect(story).toHaveAttribute('data-record-id', queue[at + 1], { timeout: 30_000 });
    // At once again, while that work still slides in.
    await left();
    await expect(story).toHaveAttribute('data-record-id', queue[at + 2], { timeout: 30_000 });
    // Two swipes one after the other, the second before the first work has arrived: two works on.
    await left();
    await left();
    await expect(story).toHaveAttribute('data-record-id', queue[at + 4], { timeout: 30_000 });
    // And back the same way.
    await right();
    await right();
    await right();
    await right();
    await expect(story).toHaveAttribute('data-record-id', rid, { timeout: 30_000 });
    const downs = await page.evaluate(() => (window as unknown as { __pd: { target: string; vt: boolean }[] }).__pd);
    expect(downs.length).toBeGreaterThanOrEqual(8);
    // How many began on a transition's pictures (timing: none on a fast run is possible).
    test.info().annotations.push({ type: 'swipes during a view transition', description: String(downs.filter((d) => d.vt).length) });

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

  for (const move of ['swipe', 'tap'] as const) {
    test(`a ${move} made while a story is still a view transition’s picture counts (animations slowed tenfold)`, async ({ page }) => {
      test.slow();
      await openMap(page);
      await page.getByTestId('rail-stories').click();
      await storiesReady(page);
      const ids = await page.getByTestId('story-card').evaluateAll((cards) => cards.map((c) => (c as HTMLElement).dataset.recordId!));
      // Every animation, view transitions too, ten times slower: the story's 160 ms fade-in lasts 1.6 s.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Animation.enable');
      await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
      await page.getByTestId('story-card').first().locator('a').click();
      const story = page.getByTestId('story-view');
      await expect(story).toBeAttached({ timeout: 30_000 });
      await expect.poll(() => page.evaluate(() => document.documentElement.matches(':active-view-transition'))).toBe(true);
      const box = (await page.getByTestId('story-stage').boundingBox())!;
      if (move === 'swipe') {
        const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await swipe(page, { x: mid.x + 120, y: mid.y }, { x: mid.x - 120, y: mid.y + 6 }, 4);
        await expect(story).toHaveAttribute('data-record-id', ids[1], { timeout: 30_000 });
      } else {
        // On its right side: the second part; never the card that lies under the story.
        await page.touchscreen.tap(box.x + box.width * 0.8, box.y + 60);
        await expect(story).toHaveAttribute('data-index', '1');
        await expect(story).toHaveAttribute('data-record-id', ids[0]);
        await expect(page).toHaveURL(new RegExp(`/s/${ids[0]}$`));
      }
      await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
      await cdp.detach();
    });
  }

  test('a part longer than the screen scrolls; pulled down at its top it closes, pushed up at its foot it opens the full page', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: W, height: 560 });
    await openMap(page);
    const { rid } = await openFirstStory(page);
    const part = page.locator('[data-story-part][data-current]');
    await expect(part).toHaveAttribute('data-story-part', 'what');
    await expect(part).toHaveAttribute('data-scrolls', '');
    const box = (await page.getByTestId('story-stage').boundingBox())!;
    const x = box.x + box.width / 2;
    // The browser's own scroll, once the story has faded in (a push during the fade: the next test).
    await expect.poll(() => page.evaluate(() => document.documentElement.matches(':active-view-transition'))).toBe(false);
    // A push up in the middle of the part is a scroll: the part moves, the story stays.
    await swipe(page, { x, y: box.y + box.height - 40 }, { x: x + 2, y: box.y + 60 });
    await expect.poll(() => part.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
    await expect(page.getByTestId('story-view')).toHaveAttribute('data-record-id', rid);
    // Back at its top: a pull down closes the story.
    await part.evaluate((el) => (el.scrollTop = 0));
    await swipe(page, { x, y: box.y + 30 }, { x: x + 2, y: box.y + 250 });
    await expect(page.getByTestId('story-view')).toHaveCount(0);
    await expect.poll(() => paneOf(page)).toBe('stories');
    // At its foot: a push up opens the work's page.
    await page.getByTestId('story-card').first().locator('a').click();
    await expect(page.getByTestId('story-view')).toBeVisible({ timeout: 30_000 });
    await expect(part).toHaveAttribute('data-scrolls', '');
    await part.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await swipe(page, { x, y: box.y + box.height - 30 }, { x: x + 2, y: box.y + 40 });
    await expect(page).toHaveURL(new RegExp(`/w/${rid}$`), { timeout: 30_000 });
  });

  test('a push made while a story fades in or the next work slides in scrolls the part; a pull at its top closes (animations slowed tenfold)', async ({ page }) => {
    test.slow();
    // Whether each finger came down while a view transition ran (the part is only a picture then).
    await page.addInitScript(() => {
      const w = window as unknown as { __pd: boolean[] };
      w.__pd = [];
      document.addEventListener('pointerdown', () => w.__pd.push(document.documentElement.matches(':active-view-transition')), true);
    });
    await page.setViewportSize({ width: W, height: 560 });
    await openMap(page);
    await page.getByTestId('rail-stories').click();
    await storiesReady(page);
    const ids = await page.getByTestId('story-card').evaluateAll((cards) => cards.map((c) => (c as HTMLElement).dataset.recordId!));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
    const inTransition = () => page.evaluate(() => document.documentElement.matches(':active-view-transition'));
    const lastDown = () => page.evaluate(() => (window as unknown as { __pd: boolean[] }).__pd.at(-1));
    const story = page.getByTestId('story-view');
    const part = page.locator('[data-story-part][data-current]');

    // The story fades in (1.6 s now): a push up at once scrolls its first part.
    await page.getByTestId('story-card').first().locator('a').click();
    await expect(story).toBeAttached({ timeout: 30_000 });
    await expect.poll(inTransition).toBe(true);
    const box = (await page.getByTestId('story-stage').boundingBox())!;
    const x = box.x + box.width / 2;
    await expect(part).toHaveAttribute('data-scrolls', '');
    await swipe(page, { x, y: box.y + box.height - 40 }, { x: x + 2, y: box.y + 60 }, 8, cdp);
    expect(await lastDown(), 'the finger came down on the fade-in’s pictures').toBe(true);
    await expect.poll(() => part.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
    await expect(story).toHaveAttribute('data-record-id', ids[0]);
    await expect(story).toHaveAttribute('data-index', '0');
    await expect(page).toHaveURL(new RegExp(`/s/${ids[0]}$`));

    // The next work slides in (2.4 s now): a push up at once scrolls *its* first part.
    await expect.poll(inTransition, { timeout: 10_000 }).toBe(false);
    await swipe(page, { x: x + 120, y: box.y + box.height / 2 }, { x: x - 120, y: box.y + box.height / 2 + 6 }, 4, cdp);
    await expect(story).toHaveAttribute('data-record-id', ids[1], { timeout: 30_000 });
    await expect.poll(inTransition).toBe(true);
    await expect(part).toHaveAttribute('data-scrolls', '');
    expect(await part.evaluate((el) => el.scrollTop)).toBe(0);
    await swipe(page, { x, y: box.y + box.height - 40 }, { x: x + 2, y: box.y + 60 }, 8, cdp);
    expect(await lastDown(), 'the finger came down on the slide’s pictures').toBe(true);
    await expect.poll(() => part.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
    await expect(story).toHaveAttribute('data-record-id', ids[1]);
    await expect(page).toHaveURL(new RegExp(`/s/${ids[1]}$`));

    // Back to the first work, and while it slides in, a pull down at its top closes the story.
    await expect.poll(inTransition, { timeout: 10_000 }).toBe(false);
    await swipe(page, { x: x - 120, y: box.y + box.height / 2 }, { x: x + 120, y: box.y + box.height / 2 + 6 }, 4, cdp);
    await expect(story).toHaveAttribute('data-record-id', ids[0], { timeout: 30_000 });
    await expect.poll(inTransition).toBe(true);
    await swipe(page, { x, y: box.y + 30 }, { x: x + 2, y: box.y + 250 }, 8, cdp);
    expect(await lastDown(), 'the finger came down on the slide’s pictures').toBe(true);
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
    await cdp.detach();
    await expect(page.getByTestId('story-view')).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(() => paneOf(page)).toBe('stories');
  });

  test('the last part is as tall as the others (its note is spoken, not shown between the buttons)', async ({ page }) => {
    await openMap(page);
    await openFirstStory(page);
    const height = () => page.locator('[data-story-part][data-current]').evaluate((el) => el.clientHeight);
    const first = await height();
    const parts = await page.getByTestId('story-marks').locator('li').count();
    for (let i = 1; i < parts; i++) await page.getByTestId('story-next').click();
    await expect(page.getByTestId('story-view')).toHaveAttribute('data-index', String(parts - 1));
    expect(await height()).toBe(first);
    expect(nfc(await page.getByTestId('story-last').textContent())).toBe(nfc('এই কাজের শেষ অংশ।'));
    await expect(page.getByTestId('story-last')).toHaveClass(/sr-only/);
  });

  test('"how we know where" is never empty: every story of two places ends on what DeshMap knows of the place', async ({ page }) => {
    test.slow();
    const ids: string[] = [];
    for (const place of [PLACE, 'U-339']) {
      const res = await page.request.get(`/api/stories?place=${place}`, { headers: OWN_PAGE });
      const feed = (await res.json()) as { sections: { items: { recordId: string }[] }[] };
      ids.push(...feed.sections.flatMap((s) => s.items.map((w) => w.recordId)).slice(0, 12));
    }
    expect(ids.length).toBeGreaterThan(12);
    let fallen = 0;
    let how = 0;
    // The sentences of story.where.basis.* (story-facts.ts whereBasis): how the area was read.
    const basis = /রেকর্ডের নিজের লেখায় আছে|রেকর্ডের লেখায় .* নাম আছে, আর কাজ দেওয়া দপ্তরটিও|টেন্ডারের লটের তথ্যে|এলজিইডির রাস্তার আইডি|এলজিইডির একটি রাস্তার আইডি|দেখানো জায়গাটি কাজ দেওয়া দপ্তরের|কাজ দেওয়া দপ্তরের যেসব কাজের জায়গা জানা|স্থানীয় পরিষদের নিজের ওয়েবসাইটে/;
    for (const id of ids) {
      const html = await (await page.request.get(`/s/${id}`)).text();
      const where = html.slice(html.indexOf('data-story-part="where"'));
      expect(where.includes('data-testid="how-we-know"'), `${id}: the "where" part says how we know`).toBe(true);
      if (/data-testid="how-we-know"[^>]*data-fallback/.test(where)) {
        fallen++;
        const lines = where.slice(where.indexOf('data-testid="how-lines"'), where.indexOf('data-testid="how-lines"') + 4000);
        if (basis.test(lines.normalize('NFC'))) how++;
      }
    }
    // Most works at union or upazila precision have no particular way of knowing to tell…
    expect(fallen).toBeGreaterThan(0);
    // …but how the area was read is stored, and said (X3 second check: it said where, not how).
    test.info().annotations.push({ type: 'fallback stories that say how the area was read', description: `${how} of ${fallen}` });
    expect(how).toBeGreaterThan(fallen / 2);
    // The words: the small map's own honest sentence.
    const sample = await page.request.get(`/s/${ids[0]}`);
    expect(sample.ok()).toBe(true);
  });

  test('cards with the same headline are told apart by the official title, muted under it and in the link’s name', async ({ page }) => {
    // Savar: six open road tenders whose headlines are all "সাভার উপজেলায় রাস্তার কাজ" (X3 second check).
    await openMap(page, '?place=U-153');
    await page.getByTestId('rail-stories').click();
    await storiesReady(page);
    const cards = await page.getByTestId('story-card').evaluateAll((els) =>
      els.map((el) => ({
        headline: (el.querySelector('h3 a')?.firstChild?.textContent ?? '').trim(),
        title: el.querySelector('[data-testid="story-card-title"]')?.textContent?.trim() ?? null,
        name: el.querySelector('h3 a')?.textContent ?? '',
        lines: el.querySelector('[data-testid="story-card-title"]') ? Math.round(el.querySelector('[data-testid="story-card-title"]')!.getBoundingClientRect().height) : 0,
      })),
    );
    const byHeadline = new Map<string, (string | null)[]>();
    for (const c of cards) byHeadline.set(c.headline, [...(byHeadline.get(c.headline) ?? []), c.title]);
    const repeated = [...byHeadline.entries()].filter(([, titles]) => titles.length > 1);
    expect(repeated.length, 'some headlines repeat').toBeGreaterThan(0);
    for (const [headline, titles] of repeated) {
      expect(titles.every(Boolean), `every "${headline}" card names its work`).toBe(true);
      expect(new Set(titles).size, `the "${headline}" cards differ`).toBeGreaterThan(1);
    }
    for (const c of cards.filter((c) => c.title)) {
      expect(c.name, 'the title is part of the link’s name').toContain(c.title!);
      // Two lines at most (text-small: 20 px a line).
      expect(c.lines).toBeLessThanOrEqual(44);
    }
    await page.getByTestId('story-card-title').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/x3-stories-titles.png` });
  });

  test('a long official title is clamped to three lines, with a button that shows it whole', async ({ page }) => {
    const res = await page.request.get(`/api/stories?place=U-339`, { headers: OWN_PAGE });
    const feed = (await res.json()) as { sections: { items: { recordId: string; title: string | null }[] }[] };
    const long = feed.sections.flatMap((s) => s.items).find((w) => (w.title ?? '').length > 300);
    test.skip(!long, 'no work with a long title in Shibganj today');
    await page.goto(`/s/${long!.recordId}`);
    const more = page.getByTestId('story-original-more');
    await expect(more).toBeVisible();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    const box = page.getByTestId('story-original').locator('p');
    const clamped = await box.evaluate((el) => el.clientHeight);
    expect(clamped).toBeLessThan(80);
    await page.screenshot({ path: `${SCREENSHOTS}/x3-story-long-title.png` });
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    // The button keeps its own tap: the story stays on its first part.
    await expect(page.getByTestId('story-view')).toHaveAttribute('data-index', '0');
    expect(await box.evaluate((el) => el.clientHeight)).toBeGreaterThan(clamped);
  });

  test('the list comes back where the reader was after a work’s full page and Back, Back; the focus returns to the card', async ({ page }) => {
    test.slow();
    await openMap(page);
    await page.getByTestId('rail-stories').click();
    await storiesReady(page);
    const pane = page.getByTestId('stories-pane');
    await pane.evaluate((el) => (el.scrollTop = 900));
    await page.waitForTimeout(200);
    const top = await pane.evaluate((el) => el.scrollTop);
    expect(top).toBeGreaterThan(400);
    // A card in view.
    const rid = await page.evaluate(() => {
      for (const a of document.querySelectorAll<HTMLElement>('[data-story-card]')) {
        const r = a.getBoundingClientRect();
        if (r.top > 120 && r.bottom < 520) return a.dataset.storyCard!;
      }
      return null;
    });
    expect(rid).not.toBeNull();
    await page.locator(`[data-story-card="${rid}"]`).click();
    await expect(page.getByTestId('story-view')).toHaveAttribute('data-record-id', rid!, { timeout: 30_000 });
    // Closed by its button: the focus is back on the card, the list where it was.
    await page.getByTestId('story-close').click();
    await expect(page.getByTestId('story-view')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.storyCard ?? null)).toBe(rid);
    expect(Math.abs((await pane.evaluate((el) => el.scrollTop)) - top)).toBeLessThan(4);
    // Now the full page, then Back twice.
    await page.locator(`[data-story-card="${rid}"]`).click();
    await expect(page.getByTestId('story-view')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('story-page').click();
    await expect(page).toHaveURL(new RegExp(`/w/${rid}$`), { timeout: 30_000 });
    await page.goBack();
    await expect(page.getByTestId('story-view')).toBeVisible({ timeout: 30_000 });
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/\\?place=${PLACE}&pane=stories$`));
    await expect(page.getByTestId('story-view')).toHaveCount(0);
    await expect(pane).toHaveAttribute('data-status', 'ready');
    await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBeGreaterThan(top - 4);
    expect(Math.abs((await pane.evaluate((el) => el.scrollTop)) - top)).toBeLessThan(4);
    await expect(page.locator(`[data-story-card="${rid}"]`)).toBeInViewport();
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
    const res = await page.request.get(`/api/stories?place=${PLACE}`, { headers: OWN_PAGE });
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
    // A modal dialog that takes the focus (X3 check: it had no role and the focus stayed behind).
    await expect(page.getByTestId('pane-stories')).toHaveAttribute('role', 'dialog');
    await expect(page.getByTestId('pane-stories')).toHaveAttribute('aria-modal', 'true');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('pane-stories');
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
    // The focus goes to the place's heading on the map, not to <body> (X3 second check).
    await expect(page.getByTestId('place-title')).toBeFocused();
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
        const parts = await page.getByTestId('story-marks').locator('li').count();
        for (let i = 4; i < parts; i++) await page.getByTestId('story-next').click();
        await page.waitForTimeout(300);
        await shot('story-where');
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
