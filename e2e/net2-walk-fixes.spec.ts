import { randomBytes } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import { cleanSignup, e2eAccount, randomDetail, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { join as joinBn } from '../src/lib/i18n/messages/bn/join';
import { join as joinEn } from '../src/lib/i18n/messages/en/join';
import { expect, mapReady, test } from './fixtures';

// Network step 2 (sign-up), card C17: the fixes from the walk that change what a screen does (the
// words alone are held by the i18n tests and the specs that name them). Run with E2E_NET2=1. The
// server writes to the live `app` schema: every account here is this spec's own ("e2e…", made-up
// addresses) and removed by it; the network addresses are this file's own (198.51.100.20–59).

const made: E2eAccount[] = [];
// Accounts made through the sheet (C18): found by their "e2e…" name, and their made-up addresses.
const names: string[] = [];
const joined: { way: 'email'; detail: string }[] = [];

test.afterEach(async () => {
  const byName = names.length ? (await e2eDb()<{ account_id: string }[]>`select account_id from app.account where display_name = any(${names})`).map((r) => r.account_id) : [];
  await cleanSignup({ accounts: [...made.map((a) => a.accountId), ...byName], details: [...made.map((a) => ({ way: a.way, detail: a.detail })), ...joined] });
  made.length = 0;
  names.length = 0;
  joined.length = 0;
});
test.afterAll(async () => {
  await closeE2eDb();
});

const WORDS = { bn: contribBn, en: contribEn } as const;
const say = (lang: 'bn' | 'en', key: keyof typeof contribEn): string => {
  const m = WORDS[lang][key];
  if (typeof m !== 'string') throw new Error(`${key} is a plural`);
  return m;
};

function ip(): string {
  return `198.51.100.${20 + Math.floor(Math.random() * 40)}`;
}

async function member(context: BrowserContext, baseURL: string, lang: 'bn' | 'en', options: Parameters<typeof e2eAccount>[0] = {}): Promise<E2eAccount> {
  const account = await e2eAccount(options);
  made.push(account);
  const address = ip();
  await context.setExtraHTTPHeaders({ 'x-real-ip': address, 'x-forwarded-for': address });
  await context.addCookies([
    { name: 'lang', value: lang, url: baseURL },
    { ...account.cookie, url: baseURL },
  ]);
  return account;
}

/** A visitor of this spec's own: the language, and an address of its own range. */
async function visitor(context: BrowserContext, baseURL: string, lang: 'bn' | 'en') {
  const address = ip();
  await context.setExtraHTTPHeaders({ 'x-real-ip': address, 'x-forwarded-for': address });
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }]);
}

const JOIN = { bn: joinBn, en: joinEn } as const;
const fill = (s: string, values: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');
const KAPASIA = 'U-166';

interface Point {
  lng: number;
  lat: number;
  upazilaId: string;
  upazilaBn: string;
  upazilaEn: string;
}
let found: Point | null = null;
/** A made-up point inside one union and its upazila, computed from pub (never anyone's address). */
async function point(): Promise<Point> {
  if (found) return found;
  const [p] = await e2eDb()<{ upazila_id: string; z_bn: string; z_en: string; lng: number; lat: number }[]>`
    select z.place_id as upazila_id, z.name_bn as z_bn, z.name_en as z_en, st_x(x.pt) as lng, st_y(x.pt) as lat
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_pointonsurface(st_intersection(u.geom, z.geom)) as pt) x
     where u.tier = 'union' and u.status = 'current' and u.geom is not null
       and z.tier = 'upazila' and z.status = 'current' and z.geom is not null and z.place_id <> ${KAPASIA}
       and (select count(*) from pub.place o where o.status = 'current' and o.geom is not null
               and o.tier in ('union', 'pourashava', 'upazila', 'city_corporation') and st_intersects(o.geom, x.pt)) = 2
     order by u.place_id desc offset 11 limit 1`;
  if (!p) throw new Error('no union in pub to place a made-up point in');
  found = { lng: p.lng, lat: p.lat, upazilaId: p.upazila_id, upazilaBn: p.z_bn, upazilaEn: p.z_en };
  return found;
}
const upazilaOf = (p: Point, lang: 'bn' | 'en') => (lang === 'bn' ? `${p.upazilaBn} উপজেলা` : `${p.upazilaEn} Upazila`);

async function grant(context: BrowserContext, baseURL: string, p: Point) {
  await context.grantPermissions(['geolocation'], { origin: new URL(baseURL).origin });
  await context.setGeolocation({ longitude: p.lng, latitude: p.lat, accuracy: 18 });
}

/** From the feed with Kapasia on the map, a new email account up to the area step. */
async function joinToArea(page: Page, lang: 'bn' | 'en'): Promise<string> {
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  await page.goto(`/?place=${KAPASIA}`);
  await mapReady(page);
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
  await page.getByTestId(wide ? 'sheet-feed-link' : 'rail-stories').click();
  await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('join-button').click();
  await expect(page.getByTestId('join-way-email')).toBeVisible({ timeout: 30_000 });
  const email = randomDetail('email');
  joined.push({ way: 'email', detail: email });
  await page.getByTestId('join-way-email').click();
  await page.getByTestId('join-address-input').fill(email);
  const since = Date.now();
  await page.getByTestId('join-send').click();
  const mail = await readOutbox(email, { since });
  await page.getByTestId('join-code-input').fill(mail.code!);
  const name = `e2e ${Math.random().toString(36).slice(2, 7)} ${lang === 'bn' ? 'রহিমা' : 'Rahima'}`;
  names.push(name);
  await page.getByTestId('join-name-input').fill(name);
  await page.getByTestId('join-finish').click();
  await expect(page.getByTestId('join-area')).toBeVisible({ timeout: 30_000 });
  return name;
}

async function accountOf(name: string) {
  const [a] = await e2eDb()<{ area_place_id: string | null; here_on: boolean; positions: number }[]>`
    select area_place_id, here_on, (select count(*)::int from app.member_position m where m.account_id = a.account_id) as positions
      from app.account a where a.display_name = ${name}`;
  return a;
}

async function openMe(page: Page, hash = '') {
  await page.goto(`/me${hash}`);
  await expect(page.getByTestId('ways-panel')).toBeVisible({ timeout: 30_000 });
}

for (const lang of ['bn', 'en'] as const) {
  const w = (key: keyof typeof contribEn) => say(lang, key);

  test.describe(`C17 walk fixes (${lang})`, () => {
    test('item 1: a sign-up toast goes away by itself and does not come back', async ({ page, context, baseURL }) => {
      await member(context, baseURL!, lang);
      await openMe(page, '#join=done');
      const toast = page.getByText(w('me.way.added.facebook'));
      await expect(toast).toBeVisible();
      // About six seconds, then gone; a refresh of the page under it does not bring it back.
      await expect(toast).toBeHidden({ timeout: 9_000 });
      await page.waitForTimeout(2_000);
      await expect(toast).toBeHidden();
    });

    test('item 2: signed in from /following, the Join line goes as the sheet closes, before the page’s refresh', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      const account = await e2eAccount({ way: 'email' });
      made.push(account);
      await page.goto('/following');
      const banner = page.getByTestId('following-join');
      await expect(banner).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('join-button').click();
      await expect(page.getByTestId('join-way-email')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('join-way-email').click();
      await page.getByTestId('join-address-input').fill(account.detail);
      const since = Date.now();
      await page.getByTestId('join-send').click();
      await expect(page.getByTestId('join-code')).toBeVisible({ timeout: 30_000 });
      const mail = await readOutbox(account.detail, { since });
      // The page's refresh is held back: the line must not wait for it.
      await page.route('**/following**', async (route) => {
        if (route.request().headers()['rsc']) await new Promise((r) => setTimeout(r, 6_000));
        await route.continue().catch(() => {});
      });
      await page.getByTestId('join-code-input').fill(mail.code!);
      await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      await expect(banner).toHaveCount(0, { timeout: 1_500 });
    });

    test('item 6 and 10: /me speaks the sheet’s words; "Add a passkey" with none, "another" only with one', async ({ page, context, baseURL }) => {
      const account = await member(context, baseURL!, lang);
      await openMe(page);
      await expect(page.getByTestId('account-signed-in')).toContainText(w('me.signedInNote.ways'));
      await expect(page.getByTestId('signout')).toHaveText(w('me.signOut.ways'));
      await expect(page.getByTestId('add-passkey')).toHaveText(w('me.passkey.add.first'));
      const id = `e2e-c17-${randomBytes(12).toString('base64url')}`;
      await e2eDb()`insert into app.passkey (credential_id, account_id, public_key, device_type) values (${id}, ${account.accountId}, ${Buffer.from([1, 2, 3])}, 'multiDevice')`;
      await openMe(page, '?again=1');
      await expect(page.getByTestId('add-passkey')).toHaveText(w('me.passkey.add'));
    });
  });
}

// The second walk (C18): every position line on screen tells the present state; with "Keep my area
// where I am" on and its place known the step goes on; the offered place looks like a thing to tap.
for (const lang of ['bn', 'en'] as const) {
  const w = (key: keyof typeof contribEn) => say(lang, key);
  const j = (key: keyof typeof joinEn) => JOIN[lang][key] as string;

  test.describe(`C18 second walk (${lang})`, () => {
    test('item 1, sheet: on, off, then "Where I am now": no "deleted" line beside "stored"; off after it takes "stored" away', async ({ page, context, baseURL }) => {
      const p = await point();
      await visitor(context, baseURL!, lang);
      await grant(context, baseURL!, p);
      const name = await joinToArea(page, lang);
      const sheet = page.getByTestId('join-sheet');
      const sw = page.getByTestId('here-switch');

      await sw.click();
      await expect(page.getByTestId('here-toggle-place')).toContainText(upazilaOf(p, lang), { timeout: 30_000 });
      await sw.click();
      await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
      await expect(page.getByTestId('here-toggle-line')).toHaveText(w('position.here.off.deleted'));

      // The order the walk found: the old "deleted" line must go when a position is stored.
      await page.getByTestId('where-i-am').click();
      await expect(page.getByTestId('where-i-am-stored')).toHaveText(w('position.stored'), { timeout: 30_000 });
      await expect(sheet).not.toContainText(w('position.here.off.deleted'));
      await expect(sheet).not.toContainText(w('position.here.off'));
      expect(await accountOf(name)).toMatchObject({ positions: 1, here_on: false });

      // The other order: stored by "Where I am now", then deleted by the switch: "stored" goes.
      await sw.click();
      await expect(sw).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
      await expect(page.getByTestId('here-toggle-place')).toContainText(upazilaOf(p, lang), { timeout: 30_000 });
      await sw.click();
      await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
      await expect(page.getByTestId('here-toggle-line')).toHaveText(w('position.here.off.deleted'));
      await expect(page.getByTestId('where-i-am-stored')).toHaveCount(0);
      await expect(sheet).not.toContainText(w('position.stored'));
      expect(await accountOf(name)).toMatchObject({ positions: 0, here_on: false });
    });

    test('item 1, /me: "Where I am now" makes the stored-position row say stored at once; the switch and "Delete it" keep every line true', async ({ page, context, baseURL }) => {
      const p = await point();
      await member(context, baseURL!, lang, { areaPlaceId: KAPASIA });
      await grant(context, baseURL!, p);
      await openMe(page);
      const row = page.getByTestId('position-row');
      const sw = page.getByTestId('here-switch');
      await expect(page.getByTestId('position-state')).toHaveText(w('me.position.none'));

      await page.getByTestId('area-row-change').click();
      await page.getByTestId('where-i-am').click();
      await expect(page.getByTestId('where-i-am-stored')).toHaveText(w('position.stored.me'), { timeout: 30_000 });
      // Before any other press: the row below already says stored.
      await expect(row).toHaveAttribute('data-stored', 'true', { timeout: 5_000 });
      await expect(page.getByTestId('position-state')).not.toHaveText(w('me.position.none'));

      // Off by the switch: "stored" goes from the placed lines and the row says none.
      await sw.click();
      await expect(sw).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
      await expect(page.getByTestId('here-toggle-place')).toContainText(upazilaOf(p, lang), { timeout: 30_000 });
      await sw.click();
      await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
      await expect(page.getByTestId('here-toggle-line')).toHaveText(w('position.here.off.deleted'));
      await expect(page.getByTestId('where-i-am-stored')).toHaveCount(0);
      await expect(page.getByTestId('position-state')).toHaveText(w('me.position.none'), { timeout: 5_000 });

      // On again (stored), then "Delete it": the switch goes off at once and nothing says stored.
      await sw.click();
      await expect(sw).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
      await expect(row).toHaveAttribute('data-stored', 'true', { timeout: 5_000 });
      await expect(page.getByTestId('here-toggle-line')).not.toContainText(w('position.here.off.deleted'));
      await page.getByTestId('position-delete').click();
      await expect(page.getByTestId('position-line')).toHaveText(w('me.position.deleted'), { timeout: 30_000 });
      await expect(page.getByTestId('position-state')).toHaveText(w('me.position.none'));
      await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 5_000 });
      await expect(page.getByTestId('here-toggle-place')).toHaveText('');
      await expect(page.getByTestId('where-i-am-stored')).toHaveCount(0);
    });

    test('N4 and N5, /me: the add buttons share one look and one width; "Yes, delete it now" is the red one, "Keep my account" has the focus', async ({ page, context, baseURL }) => {
      await member(context, baseURL!, lang);
      await openMe(page);
      const adds = page.locator('[data-testid="ways-panel"] :is([data-testid^="add-"], [data-testid="join-facebook"])');
      await expect(adds.first()).toBeVisible();
      const looks = await adds.evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          const c = getComputedStyle(e);
          return { width: Math.round(r.width), border: c.borderTopColor, background: c.backgroundColor, radius: c.borderTopLeftRadius };
        }),
      );
      expect(looks.length).toBeGreaterThanOrEqual(3);
      for (const look of looks) expect(look).toEqual(looks[0]);
      await page.getByTestId('delete-open').click();
      await expect(page.getByTestId('delete-keep')).toBeFocused();
      const red = await page.getByTestId('delete-confirm').evaluate((e) => [getComputedStyle(e).borderTopColor, getComputedStyle(e).color]);
      const alarm = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.className = 'text-st-overdue';
        document.body.append(probe);
        const c = getComputedStyle(probe).color;
        probe.remove();
        return c;
      });
      expect(red).toEqual([alarm, alarm]);
    });

    test('items 2 and 3, sheet: the offered place is a button with a verb; with "Keep my area" on and its place known the step goes on', async ({ page, context, baseURL }) => {
      const p = await point();
      await visitor(context, baseURL!, lang);
      await grant(context, baseURL!, p);
      const name = await joinToArea(page, lang);

      // Item 3: a verb, the line under it, a chevron; not the filled "chosen" look before a tap.
      const offered = page.getByTestId('join-area-offered');
      await expect(offered).toHaveAttribute('data-place-id', KAPASIA);
      // The verb around the place's name (the name as pub writes it, held by net2-area-passkey).
      const [before, after] = j('area.offered.choose').split('{place}');
      const label = offered.locator('span.font-semibold');
      if (before) await expect(label).toContainText(before.trim());
      if (after) await expect(label).toContainText(after.trim());
      await expect(offered).toContainText(j('area.offered'));
      await expect(offered).toHaveAttribute('data-chosen', 'false');
      await expect(page.getByTestId('join-area-offered-chevron')).toBeVisible();
      await expect(page.getByTestId('join-area-continue')).toHaveCount(0);

      // Item 2: on, the place known: the card at the top names it, "Continue" goes on.
      const sw = page.getByTestId('here-switch');
      await sw.click();
      const line = fill(w('position.here.place'), { place: upazilaOf(p, lang) });
      await expect(page.getByTestId('here-toggle-place')).toHaveText(line, { timeout: 30_000 });
      await expect(page.getByTestId('join-area-here')).toHaveText(line);
      await expect(offered).toHaveAttribute('data-chosen', 'false');
      await expect(page.getByTestId('join-area-continue')).toHaveText(j('area.continue'));
      await expect(page.getByTestId('join-area-skip')).toBeVisible();

      // Off again: the card and the way on go with it.
      await sw.click();
      await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
      await expect(page.getByTestId('join-area-here')).toHaveCount(0);
      await expect(page.getByTestId('join-area-continue')).toHaveCount(0);

      await sw.click();
      await expect(page.getByTestId('join-area-continue')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('join-area-continue').click();
      await expect(page.getByTestId('join-passkey-offer')).toBeVisible({ timeout: 30_000 });
      // The offer names where the member is now, in the switch's words: never "your area".
      await expect(page.getByTestId('join-passkey-area')).toHaveText(fill(j('here.place'), { place: upazilaOf(p, lang) }));
      // The server is not changed: "keep" on sets no chosen area.
      expect(await accountOf(name)).toMatchObject({ here_on: true, area_place_id: null, positions: 1 });
    });
  });
}
