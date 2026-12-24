import type { BrowserContext, Page } from '@playwright/test';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, mapReady, test } from './fixtures';

// Network step 2 (sign-up), B16: a signed-in member with an area who opens DeshMap without a place
// in the address sees the map and the feed on that area; an address that names a place is always
// obeyed; "Whole country" stays one tap away; signed out, the map opens as before
// (docs/specs/network-2-sign-up/PLAN.md §2 l). Run with E2E_NET2=1. The members are made up
// (e2eAccount) and removed after; nothing is sent from the browser but page loads.

const AREA = 'U-166'; // Kapasia upazila: the member's area
const OTHER = 'D-1'; // a district elsewhere: the place an address names, and the device's last place

interface PlaceRow {
  name_bn: string;
  name_en: string;
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
}
const places: Record<string, PlaceRow> = {};
const made: E2eAccount[] = [];

test.beforeAll(async () => {
  const rows = await e2eDb()<(PlaceRow & { place_id: string })[]>`
    select place_id, name_bn, name_en, st_xmin(bbox) as xmin, st_ymin(bbox) as ymin, st_xmax(bbox) as xmax, st_ymax(bbox) as ymax
      from pub.place where place_id in (${AREA}, ${OTHER})`;
  for (const r of rows) places[r.place_id] = r;
  expect(Object.keys(places).sort()).toEqual([OTHER, AREA].sort());
});

test.afterAll(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId) });
  await closeE2eDb();
});

/** A made-up network address from the documentation range, for this test only. */
const testNet = () => `203.0.113.${1 + Math.floor(Math.random() * 254)}`;

async function member(context: BrowserContext, baseURL: string, areaPlaceId: string | null, lang: 'bn' | 'en'): Promise<E2eAccount> {
  const account = await e2eAccount({ areaPlaceId });
  made.push(account);
  await context.addCookies([
    { ...account.cookie, url: baseURL },
    { name: 'lang', value: lang, url: baseURL },
  ]);
  const ip = testNet();
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  return account;
}

async function lastPlaceOnDevice(context: BrowserContext, placeId: string) {
  await context.addInitScript(
    ({ placeId, row }) => {
      if (sessionStorage.getItem('deshmap.lastPlaceOpened') === '1') return;
      localStorage.setItem('deshmap.lastPlace', JSON.stringify({ placeId, tier: 'district', nameBn: row.name_bn, nameEn: row.name_en, bbox: [row.xmin, row.ymin, row.xmax, row.ymax] }));
    },
    { placeId, row: places[placeId] },
  );
}

const placeParam = (page: Page) => new URL(page.url()).searchParams.get('place');

/** The camera's centre is inside the place's box once the map has moved there. */
async function mapOn(page: Page, placeId: string) {
  const box = places[placeId];
  await expect
    .poll(
      async () => {
        const [lng, lat] = await page.evaluate(() => window.__deshmap!.getMap().getCenter().toArray());
        return lng > box.xmin && lng < box.xmax && lat > box.ymin && lat < box.ymax;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
}

async function openFeed(page: Page, wide: boolean) {
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
  await page.getByTestId(wide ? 'sheet-feed-link' : 'rail-stories').click();
  await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

/** Lets the page settle: a restore would have navigated by now. */
async function settled(page: Page) {
  await mapReady(page);
  await page.waitForLoadState('networkidle').catch(() => {});
}

for (const lang of ['bn', 'en'] as const) {
  test.describe(`opening on the area (${lang})`, () => {
    test('a bare address opens on the member\'s area: the sheet, the map and the feed', async ({ page, context, baseURL, viewport }) => {
      await member(context, baseURL!, AREA, lang);
      const name = lang === 'bn' ? places[AREA].name_bn : places[AREA].name_en;
      await page.goto('/');
      await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(AREA);
      await expect(page.getByTestId('place-title')).toContainText(name);
      await mapReady(page);
      await mapOn(page, AREA);
      await openFeed(page, (viewport?.width ?? 0) >= 1024);
      await expect(page.getByTestId('now-heading')).toContainText(name.slice(0, 3));
      // No sideways scroll on the phone.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test('the member\'s area comes ahead of the device\'s last place and of the live map', async ({ page, context, baseURL }) => {
      await member(context, baseURL!, AREA, lang);
      await lastPlaceOnDevice(context, OTHER);
      await context.addInitScript(() => {
        localStorage.setItem('deshmap.live.v1', '1');
        (window as unknown as { __asked: number }).__asked = 0;
        const geo = navigator.geolocation;
        geo.watchPosition = () => ((window as unknown as { __asked: number }).__asked++, 0);
        geo.getCurrentPosition = () => void (window as unknown as { __asked: number }).__asked++;
      });
      await page.goto('/');
      await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(AREA);
      await settled(page);
      expect(placeParam(page)).toBe(AREA);
      await expect(page.getByTestId('near-me')).toHaveAttribute('data-live', 'off');
      expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(0);
    });

    test('an address that names a place is obeyed', async ({ page, context, baseURL }) => {
      await member(context, baseURL!, AREA, lang);
      await page.goto(`/?place=${OTHER}`);
      await settled(page);
      await mapOn(page, OTHER);
      expect(placeParam(page)).toBe(OTHER);
      await expect(page.getByTestId('place-title')).toContainText(lang === 'bn' ? places[OTHER].name_bn : places[OTHER].name_en);
    });

    test('"Whole country" is one tap away and stays', async ({ page, context, baseURL }) => {
      await member(context, baseURL!, AREA, lang);
      await page.goto('/');
      await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(AREA);
      await mapReady(page);
      await page.getByTestId('place-close').click();
      await expect.poll(() => placeParam(page)).toBeNull();
      await expect(page.getByTestId('place-title')).toHaveCount(0);
      await settled(page);
      expect(placeParam(page)).toBeNull();
      // Opened again in the same visit (a reload), the bare address is still the country.
      await page.reload();
      await settled(page);
      expect(placeParam(page)).toBeNull();
      await expect(page.getByTestId('place-title')).toHaveCount(0);
    });
  });
}

test.describe('as before', () => {
  test('signed out, the bare address stays the country, and a device opens its last place as today', async ({ page, context, browser, baseURL }) => {
    await context.addCookies([{ name: 'lang', value: 'en', url: baseURL! }]);
    await page.goto('/');
    await settled(page);
    expect(placeParam(page)).toBeNull();
    await expect(page.getByTestId('place-title')).toHaveCount(0);

    // A fresh visit on a device with a last place: that place, as today.
    const again = await browser.newContext({ baseURL, storageState: await context.storageState() });
    await again.addCookies([{ name: 'lang', value: 'en', url: baseURL! }]);
    await lastPlaceOnDevice(again, OTHER);
    const p = await again.newPage();
    await p.goto('/');
    await expect.poll(() => placeParam(p), { timeout: 30_000 }).toBe(OTHER);
    await again.close();
  });

  test('a member without an area opens as a visitor does', async ({ page, context, baseURL }) => {
    await member(context, baseURL!, null, 'bn');
    await lastPlaceOnDevice(context, OTHER);
    await page.goto('/');
    await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(OTHER);
  });
});
