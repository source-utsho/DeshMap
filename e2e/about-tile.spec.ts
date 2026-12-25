import { closeE2eDb } from '../src/lib/contrib/testing/e2e';
import { readTile } from '../src/test/mvt';
import { expect, OWN_PAGE, test, worksTileAt, writeAboutFixture, type AboutWork } from './fixtures';

// "About here" switched on (E2E_ABOUT=1, playwright.config.ts): the works tiles of a running server
// carry the markers, thin (docs/specs/about-here, A9, A11). No layout: once, on the desktop project.

test.describe('about here, the tiles', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');
  let works: AboutWork[];
  test.beforeAll(async () => {
    works = await writeAboutFixture();
  });
  test.afterAll(() => closeE2eDb());

  const layer = async (get: () => Promise<{ status(): number; body(): Promise<Buffer> }>) => {
    const response = await get();
    expect([200, 204]).toContain(response.status());
    return response.status() === 200 ? readTile(await response.body()).find((l) => l.name === 'about') : undefined;
  };

  test('hold each marker from zoom 12, with rid, st, wt and ls only', async ({ page }) => {
    for (const work of works) {
      for (const row of work.rows) {
        const about = await layer(() => page.request.get(worksTileAt(14, row.lon, row.lat), { headers: OWN_PAGE }));
        const mine = about?.features.filter((f) => f.props.rid === work.recordId && f.props.ls === row.list) ?? [];
        expect(mine).toHaveLength(1);
        expect(Object.keys(mine[0].props).sort()).toEqual(['ls', 'rid', 'st', 'wt']);
        expect(mine[0].hasId).toBe(false);
        expect(await layer(() => page.request.get(worksTileAt(12, row.lon, row.lat), { headers: OWN_PAGE }))).toBeDefined();
        expect(await layer(() => page.request.get(worksTileAt(11, row.lon, row.lat), { headers: OWN_PAGE }))).toBeUndefined();
      }
    }
  });

  test('answer only the site’s own pages', async ({ page }) => {
    const { lon, lat } = works[0].rows[0];
    const response = await page.request.get(worksTileAt(12, lon, lat), { headers: { 'sec-fetch-site': 'cross-site' } });
    expect(response.status()).toBe(403);
    expect(response.headers()['access-control-allow-origin']).toBeUndefined();
  });
});
