import type { Page } from '@playwright/test';
import { contributePath } from '../src/lib/contrib/paths';
import { closeE2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, mapAtRest, mapIdle, mapReady, SCREENSHOTS, test, writeAboutFixture, type AboutWork } from './fixtures';

// "About here" on the map (E2E_ABOUT=1, playwright.config.ts): the ring, the disc, the legend's row and
// the taps, on made-up markers (docs/specs/about-here/SPEC.md §4, checks A2-A6, A9, A12, A13).

const RING = 'dm-about';
const NAME = { bn: 'প্রায় এখানে', en: 'About here' };

/** What the place line says of works[0]'s marker (its list is NSDI), beside the institution's name. */
const LINE = { bn: ['প্রায় এখানে, ঠিক এখানে নয়', '(এনএসডিআই)', 'মাঠে যাচাই করা হয়নি'], en: ['About here, not exact', '(NSDI)', 'Not checked on the ground'] };

/**
 * Moves the map so that a point stands in its open part, and waits for the last frame. On the phone
 * that is the strip between the search pill and the key: with the sheet at half the key stands over
 * the middle of what is left.
 */
async function show(page: Page, at: [number, number], zoom: number) {
  const phone = test.info().project.name === 'phone';
  await page.evaluate(
    ({ center, zoom, phone }) => {
      const map = window.__deshmap!.getMap();
      map.jumpTo({ center, zoom });
      if (phone) map.panBy([0, map.project(center).y - 140], { duration: 0 });
    },
    { center: at, zoom, phone },
  );
  await mapIdle(page);
  await mapAtRest(page);
  // symbols fade in after their tiles arrive
  await page.waitForTimeout(500);
}

const rings = (page: Page, recordId: string) =>
  page.evaluate(
    ({ layer, recordId }) => {
      const map = window.__deshmap!.getMap();
      if (!map.getLayer(layer)) return -1;
      const points = map.queryRenderedFeatures({ layers: [layer], filter: ['==', ['get', 'rid'], recordId] }).map((f) => {
        const p = map.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates);
        return `${Math.round(p.x / 4)},${Math.round(p.y / 4)}`;
      });
      return new Set(points).size;
    },
    { layer: RING, recordId },
  );

const discs = (page: Page) => page.evaluate(() => window.__deshmap!.getMap().querySourceFeatures('dm-about-disc').length);

async function press(page: Page, at: [number, number], dx = 0) {
  const p = await page.evaluate((at) => {
    const map = window.__deshmap!.getMap();
    const r = map.getCanvas().getBoundingClientRect();
    const q = map.project(at);
    return { x: q.x + r.left, y: q.y + r.top };
  }, at);
  if (test.info().project.name === 'phone') await page.touchscreen.tap(p.x + dx, p.y);
  else await page.mouse.click(p.x + dx, p.y);
}

const point = (w: AboutWork, i = 0): [number, number] => [w.rows[i].lon, w.rows[i].lat];

test.describe('about here, the map', () => {
  let works: AboutWork[];
  test.beforeAll(async () => {
    works = await writeAboutFixture();
  });
  test.afterAll(() => closeE2eDb());

  for (const lang of ['bn', 'en'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      test(`a ring from zoom 12, not at 11; its row in the key; its disc after a tap (${lang}, ${theme})`, async ({ page }, info) => {
        test.slow();
        const shot = (name: string) => page.screenshot({ path: `${SCREENSHOTS}/about-map-${name}-${lang}-${theme}-${info.project.name}.png` });
        await page.emulateMedia({ colorScheme: theme });
        const work = works[0];
        await page.goto(`/?place=${work.unionId}&lang=${lang}`);
        await mapReady(page);

        await show(page, point(work), 11.9);
        expect(await rings(page, work.recordId)).toBe(0);
        await show(page, point(work), 12.2);
        expect(await rings(page, work.recordId)).toBe(1);
        await shot('z12');

        // the ring is an 18 px picture of its own theme, at every zoom
        await show(page, point(work), 15);
        const image = await page.evaluate((theme) => {
          const map = window.__deshmap!.getMap();
          const id = map.listImages().find((i) => i.startsWith(`dm-ring:${theme}:`));
          const img = id ? map.getImage(id) : null;
          return img ? { width: img.data.width / img.pixelRatio, height: img.data.height / img.pixelRatio } : null;
        }, theme);
        expect(image).toEqual({ width: 18, height: 18 });

        // A6: the key's row, at the union tier
        await expect(page.getByTestId('legend-about')).toBeVisible();
        await expect(page.getByTestId('legend-about')).toContainText(NAME[lang]);

        // A4, A5: the tap, 20 px beside the ring's middle (a 44 px target), opens the work and draws the disc
        expect(await discs(page)).toBe(0);
        await show(page, point(work), 14);
        await press(page, point(work), 20);
        // the four parts of the place line, on the phone's story and in the desktop's preview alike
        const line = page.getByTestId('about-place-line').filter({ visible: true }).first();
        await expect(line).toBeVisible({ timeout: 45_000 });
        const row = work.rows[0];
        for (const part of LINE[lang]) await expect(line).toContainText(part);
        await expect(line).toContainText(lang === 'bn' ? row.feature.name_bn! : row.feature.name_en!);
        if (info.project.name === 'phone') {
          await expect(page).toHaveURL(new RegExp(`/s/${work.recordId}`), { timeout: 45_000 });
          await page.goBack();
          await expect(page).toHaveURL(/\/\?place=/);
        } else {
          await expect(page).toHaveURL(new RegExp(`[?&]work=${work.recordId}\\b`), { timeout: 45_000 });
          await expect(page.getByTestId('work-preview')).toBeVisible();
        }
        await expect.poll(() => discs(page), { timeout: 20_000 }).toBeGreaterThan(0);
        await show(page, point(work), 14);
        await shot('disc-z14');
        await show(page, point(work), 17);
        expect(await rings(page, work.recordId)).toBe(1);
        expect(await discs(page)).toBeGreaterThan(0);
        await shot('disc-z17');
      });
    }

    test(`a link to the work opens no closer than zoom 14 and says in words what the ring says (${lang})`, async ({ page }) => {
      const work = works[1];
      for (const at of [`place=${work.unionId}&`, '']) {
        await page.goto(`/?${at}work=${work.recordId}&lang=${lang}`);
        await mapReady(page);
        await mapIdle(page);
        expect(await page.evaluate(() => window.__deshmap!.getMap().getZoom())).toBeLessThanOrEqual(14);
      }
      // A12
      await expect(page.getByTestId('about-aria')).toHaveText(lang === 'bn' ? /.+: প্রায় এখানে, ঠিক নয়$/ : /.+: about here, not exact$/);
      // A5: the disc is there without a tap
      await show(page, point(work), 13);
      await expect.poll(() => discs(page)).toBeGreaterThan(0);
    });
  }

  test('a work naming two institutions has two rings, and a disc round each', async ({ page }) => {
    const work = works[2];
    await page.goto(`/?place=${work.unionId}&work=${work.recordId}`);
    await mapReady(page);
    for (const i of [0, 1]) {
      await show(page, point(work, i), 14);
      expect(await rings(page, work.recordId)).toBeGreaterThanOrEqual(1);
    }
    const centres = await page.evaluate(() => {
      const seen = new Set<string>();
      const source = window.__deshmap!.getMap().getSource('dm-about-disc') as unknown as { serialize(): { data: { features: { geometry: { coordinates: [number, number][][] } }[] } } };
      for (const f of source.serialize().data.features) seen.add(JSON.stringify(f.geometry.coordinates[0][0]));
      return seen.size;
    });
    expect(centres).toBe(2);
  });

  test('a pin 5 m from a marker is drawn over the ring and takes the tap; the ring is still drawn', async ({ page }) => {
    test.slow();
    // No such pair is in the data for sure: a pin of the page's own works layer is laid beside the ring.
    const work = works[0];
    await page.goto(`/?place=${work.unionId}`);
    await mapReady(page);
    await show(page, point(work), 15);
    expect(await rings(page, work.recordId)).toBe(1);
    const at: [number, number] = [point(work)[0], point(work)[1] + 5 / 111_195];
    await page.evaluate((at) => {
      const map = window.__deshmap!.getMap();
      const pins = map.getStyle().layers.find((l) => l.id === 'dm-pins') as unknown as Record<string, unknown>;
      map.addSource('test-pin', {
        type: 'geojson',
        data: { type: 'Feature', properties: { rid: 'C-1', st: 'under_way', wt: 'road', bs: 'typed' }, geometry: { type: 'Point', coordinates: at } },
      });
      // the pins layer itself, reading the test's point: same look, same place in the order, same taps
      const after = map.getStyle().layers[map.getStyle().layers.findIndex((l) => l.id === 'dm-pins') + 1].id;
      map.removeLayer('dm-pins');
      const copy: Record<string, unknown> = { ...pins, source: 'test-pin' };
      delete copy['source-layer'];
      map.addLayer(copy as never, after);
    }, at);
    await show(page, point(work), 15);
    expect(await page.evaluate(() => window.__deshmap!.getMap().queryRenderedFeatures({ layers: ['dm-pins'] }).length)).toBe(1);
    // AH6b: no symbol hides a ring; the pin lies over it
    expect(await rings(page, work.recordId)).toBe(1);
    const top = await page.evaluate((at) => {
      const map = window.__deshmap!.getMap();
      return map.queryRenderedFeatures(map.project(at), { layers: ['dm-about', 'dm-pins'] }).map((f) => f.layer.id);
    }, point(work));
    expect(top[0]).toBe('dm-pins');
    const clicked = page.evaluate(() => new Promise<unknown>((resolve) => window.__deshmap!.on('workClick', ({ recordId, about }) => resolve({ recordId, about }))));
    await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
    // the made-up pin's record has no page of its own to open: only the choice is looked at
    await page.route(/work=C-1|\/s\/C-1/, (route) => route.abort());
    await press(page, point(work));
    expect(await clicked).toEqual({ recordId: 'C-1' });
  });

  test('closing the place after a marker’s story takes the disc away', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'on a wide screen a tap selects the work itself');
    test.slow();
    const work = works[0];
    await page.goto(`/?place=${work.unionId}`);
    await mapReady(page);
    await show(page, point(work), 14);
    await press(page, point(work));
    await expect(page).toHaveURL(new RegExp(`/s/${work.recordId}`), { timeout: 45_000 });
    await page.goBack();
    await expect(page).toHaveURL(/\/\?place=/);
    await show(page, point(work), 14);
    expect(await discs(page)).toBeGreaterThan(0);
    await page.getByTestId('place-close').click();
    await expect(page.getByTestId('shell')).toHaveAttribute('data-place', 'BD', { timeout: 45_000 });
    await show(page, point(work), 14);
    expect(await rings(page, work.recordId)).toBe(1);
    expect(await discs(page)).toBe(0);
  });

  // AH6b (AH6 review): a test ring under a river's name was not drawn at zoom 14, 15 and 17, and a tap
  // there opened the union. A name gives way to a ring; the ring is drawn and its tap opens the work.
  test('a ring under a base-map name is drawn at zoom 14, 15 and 17, the name gives way, and a tap opens the work', async ({ page }, info) => {
    test.slow();
    const work = works[0];
    await page.goto(`/?place=${work.unionId}`);
    await mapReady(page);
    // the ring's room is placed before every base-map label (placement goes from the top layer down)
    const order = await page.evaluate(() => {
      const layers = window.__deshmap!.getMap().getStyle().layers;
      const names = layers.flatMap((l, i) => (l.type === 'symbol' && !l.id.startsWith('dm-') ? [i] : []));
      return { room: layers.findIndex((l) => l.id === 'dm-about-room'), names: names.length, highest: Math.max(...names) };
    });
    expect(order.names).toBeGreaterThan(0);
    expect(order.room).toBeGreaterThan(order.highest);
    // The ring's own two layers, reading the test's point: same look, same place in the order, same
    // taps. No name is sure to lie over the made-up markers, so the point is put under one found on screen.
    await page.evaluate(() => {
      const map = window.__deshmap!.getMap();
      map.addSource('test-about', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      for (const id of ['dm-about', 'dm-about-room']) {
        const layers = map.getStyle().layers;
        const i = layers.findIndex((l) => l.id === id);
        const copy: Record<string, unknown> = { ...layers[i], source: 'test-about' };
        delete copy['source-layer'];
        map.removeLayer(id);
        map.addLayer(copy as never, layers[i + 1].id);
      }
    });
    const put = (feature: unknown) =>
      page.evaluate((data) => (window.__deshmap!.getMap().getSource('test-about') as unknown as { setData(d: unknown): void }).setData(data), feature ?? { type: 'FeatureCollection', features: [] });
    let spot: { x: number; y: number; client: { x: number; y: number } } | null = null;
    // a spot of the open map under a drawn base-map name, with no pin, road or chip within 30 px to take the tap
    const scan = () =>
      page.evaluate(() => {
        const map = window.__deshmap!.getMap();
        const canvas = map.getCanvas();
        const r = canvas.getBoundingClientRect();
        const ids = map.getStyle().layers.map((l) => l.id);
        const names = map.getStyle().layers.filter((l) => l.type === 'symbol' && !l.id.startsWith('dm-')).map((l) => l.id);
        const exact = ids.filter((id) => /^dm-(pins|roads|chip)/.test(id));
        for (let y = 60; y < r.height - 60; y += 8)
          for (let x = 30; x < r.width - 30; x += 8) {
            if (document.elementFromPoint(r.left + x, r.top + y) !== canvas) continue;
            if (!map.queryRenderedFeatures([x, y], { layers: names }).length) continue;
            if (map.queryRenderedFeatures([[x - 30, y - 30], [x + 30, y + 30]], { layers: exact }).length) continue;
            const at = map.unproject([x, y]);
            return { x, y, at: [at.lng, at.lat] as [number, number], client: { x: r.left + x, y: r.top + y } };
          }
        return null;
      });
    // Rural unions have stretches with no name at all: look around the made-up marker, a screen at a time.
    const STEPS: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]];
    let before = point(work);
    for (const zoom of [14, 15, 17]) {
      await put(null);
      let found: Awaited<ReturnType<typeof scan>> = null;
      // first round the name found one zoom out: closer in, it is most likely still drawn there
      for (const [dx, dy] of STEPS) {
        await show(page, before, zoom);
        const centre = await page.evaluate(
          ({ at, dx, dy }) => {
            const map = window.__deshmap!.getMap();
            const p = map.project(at);
            const c = map.unproject([p.x + dx * 300, p.y + dy * 300]);
            return [c.lng, c.lat] as [number, number];
          },
          { at: before, dx, dy },
        );
        await show(page, centre, zoom);
        found = await scan();
        if (found) break;
      }
      expect(found, `a base-map name on the open map near the marker at zoom ${zoom}`).not.toBeNull();
      const here = found!;
      before = here.at;
      await put({ type: 'Feature', properties: { rid: work.recordId, st: 'under_way' }, geometry: { type: 'Point', coordinates: here.at } });
      await mapIdle(page);
      await mapAtRest(page);
      await page.waitForTimeout(500);
      const drawn = await page.evaluate(({ x, y }) => {
        const map = window.__deshmap!.getMap();
        const names = map.getStyle().layers.filter((l) => l.type === 'symbol' && !l.id.startsWith('dm-')).map((l) => l.id);
        return {
          ring: map.queryRenderedFeatures([x, y], { layers: ['dm-about'] }).map((f) => f.properties.rid as string),
          names: map.queryRenderedFeatures([x, y], { layers: names }).length,
        };
      }, here);
      expect(drawn, `zoom ${zoom}`).toEqual({ ring: [work.recordId], names: 0 });
      await page.screenshot({ path: `${SCREENSHOTS}/about-map-under-name-z${zoom}-${info.project.name}.png` });
      spot = here;
    }
    // the tap, at zoom 17, on the ring's middle: the work, not the place
    const clicked = page.evaluate(
      () =>
        new Promise<unknown>((resolve) => {
          window.__deshmap!.on('workClick', ({ recordId, about }) => resolve({ work: recordId, about }));
          window.__deshmap!.on('placeClick', (click) => resolve({ place: click }));
        }),
    );
    await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
    if (info.project.name === 'phone') await page.touchscreen.tap(spot!.client.x, spot!.client.y);
    else await page.mouse.click(spot!.client.x, spot!.client.y);
    expect(await clicked).toEqual({ work: work.recordId, about: true });
  });

  test('a road over a marker is drawn on top of the ring and takes the tap; the ring still shows', async ({ page }, info) => {
    test.slow();
    const work = works[0];
    await page.goto(`/?place=${work.unionId}`);
    await mapReady(page);
    const [lon, lat] = point(work);
    // the road layers themselves, reading the test's line: same look, same place in the order, same taps
    await page.evaluate(({ lon, lat }) => {
      const map = window.__deshmap!.getMap();
      map.addSource('test-road', {
        type: 'geojson',
        data: { type: 'Feature', properties: { rid: 'C-1', st: 'under_way', wt: 'road', bs: 'typed' }, geometry: { type: 'LineString', coordinates: [[lon - 0.01, lat - 0.004], [lon + 0.01, lat + 0.004]] } },
      });
      for (const id of ['dm-roads-casing', 'dm-roads-line']) {
        const layers = map.getStyle().layers;
        const i = layers.findIndex((l) => l.id === id);
        const copy: Record<string, unknown> = { ...layers[i], source: 'test-road' };
        delete copy['source-layer'];
        map.removeLayer(id);
        map.addLayer(copy as never, layers[i + 1].id);
      }
    }, { lon, lat });
    for (const zoom of [13, 16]) {
      await show(page, [lon, lat], zoom);
      expect(await rings(page, work.recordId)).toBe(1);
      const top = await page.evaluate((at) => {
        const map = window.__deshmap!.getMap();
        return map.queryRenderedFeatures(map.project(at), { layers: ['dm-about', 'dm-roads-line'] })[0].layer.id;
      }, [lon, lat] as [number, number]);
      expect(top).toBe('dm-roads-line');
      await page.screenshot({ path: `${SCREENSHOTS}/about-map-under-road-z${zoom}-${info.project.name}.png` });
    }
    const clicked = page.evaluate(() => new Promise<unknown>((resolve) => window.__deshmap!.on('workClick', ({ recordId, about }) => resolve({ recordId, about }))));
    await page.route(/work=C-1|\/s\/C-1/, (route) => route.abort());
    await press(page, [lon, lat]);
    expect(await clicked).toEqual({ recordId: 'C-1' });
  });

  test('"Show us" opens the pin flow, and no position leaves the phone before "pin it here"', async ({ page, context }) => {
    // A13, from the block's own link on the work page
    const here = { latitude: 23.98765, longitude: 90.12345 };
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(here);
    const sent: string[] = [];
    page.on('request', (r) => sent.push(`${r.method()} ${decodeURIComponent(r.url())} ${r.postData() ?? ''}`));
    await page.goto(`/w/${works[0].recordId}`);
    await page.getByTestId('about-here-links').getByRole('link').first().click();
    await expect(page).toHaveURL((url) => url.pathname + url.search === contributePath(works[0].recordId, 'pin'), { timeout: 45_000 });
    await expect(page.getByTestId('pin-map')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
    await page.getByTestId('pin-locate').click();
    await expect(page.getByTestId('pin-marker')).toBeVisible();
    await mapIdle(page);
    expect(sent.length).toBeGreaterThan(0);
    const { lon, lat } = works[0].rows[0];
    const positions = [here.latitude, here.longitude, lon, lat].map((v) => v.toFixed(3));
    expect(sent.filter((line) => positions.some((p) => line.includes(p)))).toEqual([]);
  });
});
