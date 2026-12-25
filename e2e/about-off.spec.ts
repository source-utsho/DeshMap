import { readFile } from 'node:fs/promises';
import { closeE2eDb } from '../src/lib/contrib/testing/e2e';
import { readTile } from '../src/test/mvt';
import { expect, mapReady, OWN_PAGE, test, worksTileAt, writeAboutFixture, type AboutWork } from './fixtures';

// "About here" with its switch (DESHMAP_ABOUT_HERE) off: nothing a visitor sees has changed
// (docs/specs/about-here, A1), though the server is given markers. Every card of the step keeps this
// file green; the switched-on tests are e2e/about-*.spec.ts, run with E2E_ABOUT=1 (playwright.config.ts).

const WORDS = /প্রায় এখানে|about here/i;

test.describe('about here, switched off', () => {
  let works: AboutWork[];
  test.beforeAll(async () => {
    works = await writeAboutFixture();
  });
  test.afterAll(() => closeE2eDb());

  test('the works tiles over the markers have no about layer', async ({ page }) => {
    // the markers are there to be read: the switch, not an empty file, keeps them away
    const file = JSON.parse(await readFile(process.env.E2E_ABOUT_FIXTURE!, 'utf8')) as unknown[];
    expect(file).toHaveLength(4);
    for (const { lon, lat } of works.flatMap((w) => w.rows)) {
      for (const z of [12, 14]) {
        const tile = await page.request.get(worksTileAt(z, lon, lat), { headers: OWN_PAGE });
        expect([200, 204]).toContain(tile.status());
        const names = tile.status() === 200 ? readTile(await tile.body()).map((l) => l.name) : [];
        expect(names.filter((n) => n !== 'pins' && n !== 'roads')).toEqual([]);
      }
    }
  });

  test('the work page keeps its place hint and says nothing of a marker', async ({ page }, info) => {
    const lang = info.project.name === 'phone' ? 'bn' : 'en';
    await page.goto(`/w/${works[0].recordId}?lang=${lang}`);
    await expect(page.getByTestId('place-hint')).toBeVisible();
    await expect(page.getByTestId('minimap')).toHaveAttribute('data-precision', '3');
    await expect(page.locator('body')).not.toContainText(WORDS);
    expect(await page.content()).not.toMatch(/Made-up Institution|বানানো প্রতিষ্ঠান/);
  });

  test('the story and the map’s preview of the work say nothing of a marker', async ({ page }) => {
    await page.goto(`/s/${works[0].recordId}`);
    await expect(page.getByTestId('story-headline')).toBeVisible();
    // the story's last part still has its line about the place the title names
    await expect(page.getByTestId('place-hint-line')).toBeAttached();
    expect(await page.content()).not.toMatch(WORDS);
    await page.goto(`/?place=${works[0].unionId}&work=${encodeURIComponent(works[0].recordId)}`);
    await expect(page.getByTestId('work-preview')).toBeAttached();
    await expect(page.locator('body')).not.toContainText(WORDS);
  });

  test('the map’s key at the union tier has no row for it', async ({ page }) => {
    await page.goto(`/?place=${works[0].unionId}`);
    await mapReady(page);
    // over a marker, close enough that it would show
    const { lon, lat } = works[0].rows[0];
    await page.evaluate((center) => window.__deshmap!.getMap().jumpTo({ center, zoom: 13 }), [lon, lat] as [number, number]);
    await expect(page.getByTestId('legend-marks')).toBeAttached();
    await expect(page.getByTestId('legend-about')).toHaveCount(0);
    // nor the map a layer that could draw one from a tile the browser kept
    expect(await page.evaluate(() => window.__deshmap!.getMap().getStyle().layers.filter((l) => l.id.startsWith('dm-about')).length)).toBe(0);
    await expect(page.locator('body')).not.toContainText(WORDS);
  });

  test('/data and a place page have no second number', async ({ page }) => {
    for (const path of ['/data', `/place/${works[0].unionId}`]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page.locator('body')).not.toContainText(WORDS);
    }
  });
});
