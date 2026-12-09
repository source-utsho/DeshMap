import type { Page } from '@playwright/test';
import { expect, mapIdle, mapReady, test } from './fixtures';

// Review round 2 (9 Dec 2026): a tap chose any chip within 10 px before the place under the finger
// (21% of taps on a phone with Gazipur selected chose a neighbour), and the selected place's own
// chip, drawn on top, made taps on the place beneath it do nothing (src/lib/map/tap.ts).

async function press(page: Page, x: number, y: number) {
  if (test.info().project.name === 'phone') await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** The part of the map no control, sheet or panel covers, in canvas pixels (the sheet's margin passed in). */
const OPEN = { top: 110, left: 40, right: 90 };
const sheetRoom = () => (test.info().project.name === 'phone' ? 420 : 140);

test.describe('map: a tap chooses the place under the finger', () => {
  test('a neighbour’s chip near the finger does not win over the place under it', async ({ page }) => {
    test.slow();
    await page.goto('/?place=D-20');
    await mapReady(page);
    await mapIdle(page);
    const probe = await page.evaluate(({ edge, bottom }) => {
      const map = window.__deshmap!.getMap();
      const c = map.getCanvas();
      const open = { top: edge.top, bottom: c.clientHeight - bottom, left: edge.left, right: c.clientWidth - edge.right };
      const rect = map.getCanvas().getBoundingClientRect();
      const chipLayers = ['dm-chips', 'dm-chips-local'];
      for (let y = open.top; y < open.bottom; y += 5) {
        for (let x = open.left; x < open.right; x += 5) {
          const fill = map.queryRenderedFeatures([x, y], { layers: ['dm-place-fill'] })[0];
          if (!fill) continue;
          if (map.queryRenderedFeatures([x, y], { layers: [...chipLayers, 'dm-chip-selected'] }).length) continue;
          const box: [[number, number], [number, number]] = [
            [x - 10, y - 10],
            [x + 10, y + 10],
          ];
          if (map.queryRenderedFeatures(box, { layers: ['dm-pins', 'dm-roads-line'].filter((l) => map.getLayer(l)) }).length) continue;
          const near = map.queryRenderedFeatures(box, { layers: chipLayers }).find((f) => f.properties.id !== fill.properties.id);
          if (near) return { x: x + rect.left, y: y + rect.top, under: String(fill.properties.id), chip: String(near.properties.id) };
        }
      }
      return null;
    }, { edge: OPEN, bottom: sheetRoom() });
    expect(probe, 'a point beside a neighbour’s chip').not.toBeNull();
    await press(page, probe!.x, probe!.y);
    await expect(page).toHaveURL(new RegExp(`[?&]place=${probe!.under}\\b`), { timeout: 45_000 });
  });

  test('a tap on the selected place’s chip chooses the place beneath it', async ({ page }) => {
    test.slow();
    await page.goto('/?place=D-20');
    await mapReady(page);
    await mapIdle(page);
    // Bring the selected chip into the open part of the map, keeping the zoom (its upazilas).
    await page.evaluate(({ edge, bottom }) => {
      const map = window.__deshmap!.getMap();
      const c = map.getCanvas();
      const open = { top: edge.top, bottom: c.clientHeight - bottom, left: edge.left, right: c.clientWidth - edge.right };
      const chip = map.queryRenderedFeatures({ layers: ['dm-chip-selected'] })[0] ?? null;
      const at = chip ? (chip.geometry as unknown as { coordinates: [number, number] }).coordinates : map.getCenter().toArray();
      const centre = map.unproject([(open.left + open.right) / 2, (open.top + open.bottom) / 2]);
      const now = map.getCenter();
      return new Promise<void>((resolve) => {
        map.once('idle', () => resolve());
        map.jumpTo({ center: [now.lng + at[0] - centre.lng, now.lat + at[1] - centre.lat] });
      });
    }, { edge: OPEN, bottom: sheetRoom() });
    const target = await page.evaluate(() => {
      const map = window.__deshmap!.getMap();
      const rect = map.getCanvas().getBoundingClientRect();
      const chip = map.queryRenderedFeatures({ layers: ['dm-chip-selected'] })[0];
      if (!chip) return null;
      const p = map.project((chip.geometry as unknown as { coordinates: [number, number] }).coordinates);
      const fill = map.queryRenderedFeatures([p.x, p.y], { layers: ['dm-place-fill'] })[0];
      const other = map.queryRenderedFeatures([p.x, p.y], { layers: ['dm-chips', 'dm-chips-local'] })[0];
      return { x: p.x + rect.left, y: p.y + rect.top, under: String((other ?? fill)?.properties.id) };
    });
    expect(target, 'the selected chip is drawn').not.toBeNull();
    expect(target!.under).not.toBe('D-20');
    await press(page, target!.x, target!.y);
    await expect(page).toHaveURL(new RegExp(`[?&]place=${target!.under}\\b`), { timeout: 45_000 });
  });
});

// Review round 2: a desktop framed a chosen upazila at zoom 10.9, shading its unions, where most of
// its works (known only as "somewhere in this upazila") count in none: its own area read "none".
test.describe('map: a chosen upazila is shaded by its own count', () => {
  test('the camera frames it inside the upazila tier on every screen', async ({ page }) => {
    await page.goto('/?place=U-166');
    await mapReady(page);
    await mapIdle(page);
    await expect(page.getByTestId('map-legend')).toHaveAttribute('data-tier', 'upazila');
    expect(await page.evaluate(() => window.__deshmap!.getMap().getZoom())).toBeLessThan(10);
  });
});
