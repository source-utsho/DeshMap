import type { BrowserContext, Page, Request } from '@playwright/test';
import { cleanSignup, e2eAccount, randomDetail, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { join as joinBn } from '../src/lib/i18n/messages/bn/join';
import { join as joinEn } from '../src/lib/i18n/messages/en/join';
import { expect, mapReady, PREVIEW_KEY, test } from './fixtures';

// Network step 2 (sign-up), the position screens: "Where I am now" (card C8 part b; SPEC B30, B32),
// "Keep my area where I am" (C9 part b; B31, B34, B35), and the account page's area and stored
// position rows with the promises the sheet makes about it (C11 part c; B15, B16, B17). Run with
// E2E_NET2=1. Passkeys need a real domain, so the file runs on http://localhost:<port>.
//
// The server writes to the live `app` schema: every account here is this spec's own (names "e2e…",
// emails at example.com) and removed by it; the network addresses are this file's own
// (203.0.113.120–139). The browser's position is Playwright's fake one: a made-up point on the
// surface of a union's outline, computed from pub at run time, never anyone's address.
//
// POSITION_SHOTS=<dir> writes a screenshot of every new state into <dir>.

const PORT = Number(process.env.E2E_PORT || 3220);
test.use({ baseURL: `http://localhost:${PORT}` });

const SHOTS = process.env.POSITION_SHOTS;
const POSITION = '/api/auth/position';
const WORDS = { bn: { contrib: contribBn, join: joinBn }, en: { contrib: contribEn, join: joinEn } } as const;
const c = (lang: 'bn' | 'en', key: keyof typeof contribEn) => WORDS[lang].contrib[key] as string;
const j = (lang: 'bn' | 'en', key: keyof typeof joinEn) => WORDS[lang].join[key] as string;
const fill = (s: string, values: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');

const made: E2eAccount[] = [];
const names: string[] = [];
const details: { way: 'email' | 'mobile' | 'facebook'; detail: string }[] = [];

test.afterEach(async () => {
  const db = e2eDb();
  const byName = names.length ? (await db<{ account_id: string }[]>`select account_id from app.account where display_name = any(${names})`).map((r) => r.account_id) : [];
  await cleanSignup({ accounts: [...made.map((a) => a.accountId), ...byName], details: [...details] });
  made.length = 0;
  names.length = 0;
  details.length = 0;
});
test.afterAll(async () => closeE2eDb());

async function visitor(context: BrowserContext, baseURL: string, lang: 'bn' | 'en') {
  // At random in this file's own twenty: the code's limit (ten an hour) is per network address.
  const ip = `203.0.113.${120 + Math.floor(Math.random() * 20)}`;
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }]);
}

async function member(context: BrowserContext, baseURL: string, lang: 'bn' | 'en', areaPlaceId: string | null = null): Promise<E2eAccount> {
  const account = await e2eAccount({ areaPlaceId });
  made.push(account);
  details.push({ way: account.way, detail: account.detail });
  await visitor(context, baseURL, lang);
  await context.addCookies([{ ...account.cookie, url: baseURL }]);
  return account;
}

interface Point {
  lng: number;
  lat: number;
  unionId: string;
  upazilaId: string;
  unionBn: string;
  unionEn: string;
  upazilaBn: string;
  upazilaEn: string;
}
let found: Point | null = null;
/** A made-up point inside one union and its upazila (and nothing else of those tiers). */
async function point(): Promise<Point> {
  if (found) return found;
  const [p] = await e2eDb()<{ union_id: string; upazila_id: string; name_bn: string; name_en: string; z_bn: string; z_en: string; lng: number; lat: number }[]>`
    select u.place_id as union_id, z.place_id as upazila_id, u.name_bn, u.name_en, z.name_bn as z_bn, z.name_en as z_en, st_x(x.pt) as lng, st_y(x.pt) as lat
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_pointonsurface(st_intersection(u.geom, z.geom)) as pt) x
     where u.tier = 'union' and u.status = 'current' and u.geom is not null
       and z.tier = 'upazila' and z.status = 'current' and z.geom is not null
       and (select count(*) from pub.place o where o.status = 'current' and o.geom is not null
               and o.tier in ('union', 'pourashava', 'upazila', 'city_corporation') and st_intersects(o.geom, x.pt)) = 2
     order by u.place_id desc offset 7 limit 1`;
  if (!p) throw new Error('no union in pub to place a made-up point in');
  found = { lng: p.lng, lat: p.lat, unionId: p.union_id, upazilaId: p.upazila_id, unionBn: p.name_bn, unionEn: p.name_en, upazilaBn: p.z_bn, upazilaEn: p.z_en };
  return found;
}

/** The browser grants its (fake) position; every read of it is counted on the page. */
async function grant(context: BrowserContext, baseURL: string, p: Point) {
  await context.grantPermissions(['geolocation'], { origin: new URL(baseURL).origin });
  await context.setGeolocation({ longitude: p.lng, latitude: p.lat, accuracy: 18 });
}
async function countReads(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __dmReads: number };
    w.__dmReads = 0;
    if (typeof Geolocation === 'undefined') return;
    const proto = Geolocation.prototype;
    for (const name of ['getCurrentPosition', 'watchPosition'] as const) {
      const original = proto[name] as (...args: unknown[]) => unknown;
      Object.defineProperty(proto, name, {
        configurable: true,
        writable: true,
        value: function (this: Geolocation, ...args: unknown[]) {
          w.__dmReads++;
          return original.apply(this, args);
        },
      });
    }
  });
}
const reads = (page: Page) => page.evaluate(() => (window as unknown as { __dmReads: number }).__dmReads);

/** Six decimals of a coordinate: what would show if it travelled or were kept anywhere but the body. */
const digits = (x: number) => String(x).slice(0, String(x).indexOf('.') + 7);
function watch(page: Page) {
  const requests: Request[] = [];
  page.on('request', (r) => void requests.push(r));
  return {
    positions: () => requests.filter((r) => new URL(r.url()).pathname === POSITION && r.method() === 'POST'),
    heres: () => requests.filter((r) => new URL(r.url()).pathname === '/api/auth/here'),
    /** Where the point went: in which request URLs, and in which bodies (by path). */
    where: (needle: string) => ({
      urls: requests.filter((r) => r.url().includes(needle)).map((r) => r.url()),
      bodies: requests.filter((r) => (r.postData() ?? '').includes(needle)).map((r) => new URL(r.url()).pathname),
    }),
  };
}
/** Nothing of the point in the page's storage or source. */
async function noTrace(page: Page, p: Point) {
  for (const needle of [digits(p.lat), digits(p.lng)]) {
    const kept = await page.evaluate((s) => {
      const all = [...Object.keys(localStorage).map((k) => k + localStorage.getItem(k)), ...Object.keys(sessionStorage).map((k) => k + sessionStorage.getItem(k)), document.cookie];
      return all.some((v) => v.includes(s)) || document.documentElement.outerHTML.includes(s);
    }, needle);
    expect(kept, `${needle} kept on the page`).toBe(false);
  }
}

async function account(accountId: string) {
  const [a] = await e2eDb()<{ area_place_id: string | null; here_on: boolean; here_place_id: string | null; positions: number; passkeys: number }[]>`
    select area_place_id, here_on, here_place_id,
           (select count(*)::int from app.member_position m where m.account_id = a.account_id) as positions,
           (select count(*)::int from app.passkey p where p.account_id = a.account_id) as passkeys
      from app.account a where a.account_id = ${accountId}`;
  return a;
}
async function follows(accountId: string) {
  return e2eDb()<{ target_id: string; auto: boolean }[]>`select target_id, auto from app.follow where account_id = ${accountId} and kind = 'place' order by target_id`;
}
async function accountIdOf(name: string): Promise<string> {
  const [row] = await e2eDb()<{ account_id: string }[]>`select account_id from app.account where display_name = ${name}`;
  return row.account_id;
}

/** A screenshot of the screen, with `show` (a test id) scrolled into it first. */
async function shot(page: Page, name: string, show?: string) {
  if (!SHOTS) return;
  if (show) await page.getByTestId(show).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
}

/** Every visible button in `scope` is at least 44 px each way; nothing scrolls sideways (B25). */
async function fits(page: Page, scope: string) {
  const small = await page.getByTestId(scope).evaluate((root) =>
    [...root.querySelectorAll('button')]
      .filter((b) => b.getClientRects().length > 0)
      .map((b) => ({ id: b.dataset.testid ?? b.textContent, ...b.getBoundingClientRect().toJSON() }))
      .filter((r) => r.height < 44 || r.width < 44),
  );
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** From the feed, a new email account up to the area step; returns the name given. */
async function joinToArea(page: Page, lang: 'bn' | 'en'): Promise<string> {
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  await page.goto('/');
  await mapReady(page);
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
  await page.getByTestId(wide ? 'sheet-feed-link' : 'rail-stories').click();
  await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('join-button').click();
  await expect(page.getByTestId('join-ways').locator('[data-testid^="join-way-"]').first()).toBeVisible({ timeout: 30_000 });
  const email = randomDetail('email');
  details.push({ way: 'email', detail: email });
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

for (const lang of ['bn', 'en'] as const) {
  test.describe(`the position screens (${lang})`, () => {
    test('sheet: the lines before any tap, nothing read on load; "Where I am now" sets the upazila, follows it, offers the union', async ({ page, context, baseURL }) => {
      const p = await point();
      await visitor(context, baseURL!, lang);
      await grant(context, baseURL!, p);
      await countReads(page);
      const seen = watch(page);
      const name = await joinToArea(page, lang);

      // SPEC §5, said before any tap; and the area's new line (C11 c review).
      await expect(page.getByTestId('where-i-am')).toHaveText(c(lang, 'position.whereNow'));
      await expect(page.getByTestId('where-i-am-lead')).toHaveText(c(lang, 'position.whereNow.lead'));
      // What "Where I am now" alone keeps, and where to delete it (C15 item 38; SPEC §5).
      await expect(page.getByTestId('where-i-am-kept')).toHaveText(c(lang, 'position.whereNow.kept'));
      await expect(page.getByTestId('here-switch')).toContainText(c(lang, 'position.keepHere'));
      await expect(page.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'false');
      await expect(page.getByTestId('here-toggle-lead')).toHaveText(c(lang, 'position.keepHere.lead'));
      // The rest is folded behind a real disclosure, and opens (C17 item 8); the §5 lines stay out.
      const more = page.getByTestId('here-toggle-more');
      await expect(more).not.toHaveAttribute('open');
      await expect(more.locator('summary')).toHaveText(c(lang, 'position.more'));
      await expect(page.getByTestId('here-toggle-help')).toBeHidden();
      await expect(page.getByTestId('here-toggle-lead')).toBeVisible();
      await expect(page.getByTestId('where-i-am-kept')).toBeVisible();
      await expect(page.getByTestId('join-area-follows')).toHaveText(j(lang, 'area.follows'));
      expect(await reads(page)).toBe(0);
      expect(seen.positions()).toHaveLength(0);
      await fits(page, 'join-sheet');
      await shot(page, `${lang}-01-sheet-area-lines`);
      await more.locator('summary').focus();
      await page.keyboard.press('Enter');
      await expect(more).toHaveAttribute('open');
      await expect(page.getByTestId('here-toggle-help')).toBeVisible();
      await expect(page.getByTestId('here-toggle-help')).toContainText(c(lang, 'position.keepHere.follows'));
      await expect(page.getByTestId('here-toggle-help')).toContainText(c(lang, 'position.keepHere.battery'));
      await shot(page, `${lang}-01b-sheet-area-more`, 'here-toggle-help');
      await page.keyboard.press('Enter');
      await expect(more).not.toHaveAttribute('open');

      // The new line still shows with the search's list open, at 360 × 740 (the skip may scroll).
      // Back up to the top first: opening "More" scrolled the sheet down to it.
      await page.getByTestId('join-area-follows').scrollIntoViewIfNeeded();
      await page.getByTestId('join-area-search').fill(lang === 'bn' ? 'কাপাসিয়া' : 'Kapasia');
      await expect(page.getByTestId('join-area-results')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('where-i-am')).toBeHidden();
      await expect(page.getByTestId('join-area-follows')).toBeInViewport();
      // The offered place is hidden while searching: no "Or" with nothing above it (C17 m14).
      await expect(page.locator('label[for="join-area-search"]')).toHaveText(j(lang, 'area.search.first'));
      await shot(page, `${lang}-02-sheet-search-open`);
      await page.getByTestId('join-area-search').fill('');

      await page.getByTestId('where-i-am').click();
      const placed = page.getByTestId('where-i-am-placed');
      await expect(placed).toBeVisible({ timeout: 30_000 });
      await expect(placed).toHaveAttribute('data-place-id', p.upazilaId);
      await expect(page.getByTestId('where-i-am-union')).toHaveAttribute('data-place-id', p.unionId);
      await expect(page.getByTestId('where-i-am-union')).toContainText(lang === 'bn' ? p.unionBn : p.unionEn);
      // Choosing the union leaves the upazila followed: said by the button (C15 item 40).
      // The place's name as the screen writes it (with its tier word), then the line's own words.
      await expect(page.getByTestId('where-i-am-union-stays')).toContainText(lang === 'bn' ? p.upazilaBn : p.upazilaEn);
      await expect(page.getByTestId('where-i-am-union-stays')).toContainText(c(lang, 'position.union.stays').replace('{place} ', ''));
      // Stored, only the latest, and where to delete it, now that the lines under the button are gone (C17 item 9).
      await expect(page.getByTestId('where-i-am-stored')).toHaveText(c(lang, 'position.stored'));
      expect(await reads(page)).toBe(1);
      await fits(page, 'join-sheet');
      await shot(page, `${lang}-03-sheet-where-placed`, 'where-i-am-placed');

      const id = await accountIdOf(name);
      expect(await account(id)).toMatchObject({ area_place_id: p.upazilaId, positions: 1 });
      expect(await follows(id)).toEqual([{ target_id: p.upazilaId, auto: false }]);
      // The point went in one POST body, and nowhere else.
      for (const needle of [digits(p.lat), digits(p.lng)]) {
        expect(seen.where(needle)).toEqual({ urls: [], bodies: [POSITION] });
      }
      await noTrace(page, p);

      // The union, one tap away: the ordinary area address; then the sheet goes on.
      await page.getByTestId('where-i-am-union').click();
      await expect(page.getByTestId('join-passkey-offer')).toBeVisible({ timeout: 30_000 });
      expect(await account(id)).toMatchObject({ area_place_id: p.unionId });
      expect((await follows(id)).map((f) => f.target_id)).toContain(p.unionId);
    });

    test('sheet: position refused, one plain line, and the search still chooses', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      // No leave given: the browser refuses, as a member who said no would see.
      await context.clearPermissions();
      const seen = watch(page);
      const name = await joinToArea(page, lang);
      // One element per role, mounted before anything is said (C15 item 41): the alert is the same
      // element before and after the problem, and the status beside it stays a status.
      const whereBox = page.getByTestId('where-i-am-box');
      const hereBox = page.getByTestId('here-toggle');
      await expect(whereBox.locator('[role="alert"]')).toHaveCount(1);
      await expect(whereBox.locator('[role="status"]')).toHaveCount(1);
      await expect(hereBox.locator('[role="alert"]')).toHaveCount(1);
      await expect(hereBox.locator('[role="status"]')).toHaveCount(2);
      await whereBox.locator('[role="alert"]').evaluate((e) => ((e as HTMLElement & { __dmSame?: boolean }).__dmSame = true));
      await page.getByTestId('where-i-am').click();
      await expect(page.getByTestId('where-i-am-problem')).toHaveText(c(lang, 'position.denied'), { timeout: 30_000 });
      await expect(page.getByTestId('where-i-am-problem')).toHaveAttribute('role', 'alert');
      expect(await page.getByTestId('where-i-am-problem').evaluate((e) => (e as HTMLElement & { __dmSame?: boolean }).__dmSame === true)).toBe(true);
      await expect(whereBox.locator('[role="status"]')).toHaveText('');
      expect(seen.positions()).toHaveLength(0);
      await shot(page, `${lang}-04-sheet-where-refused`, 'where-i-am-problem');

      // Keep my area: refused too, it stays off and nothing was asked of the server.
      await page.getByTestId('here-switch').click();
      await expect(page.getByTestId('here-toggle-problem')).toHaveText(c(lang, 'position.denied.here'), { timeout: 30_000 });
      await expect(page.getByTestId('here-toggle-problem')).toHaveAttribute('role', 'alert');
      await expect(hereBox.locator('[role="alert"]')).toHaveCount(1);
      await expect(hereBox.locator('[role="status"]')).toHaveCount(2);
      await expect(page.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'false');
      expect(seen.heres()).toHaveLength(0);
      await shot(page, `${lang}-05-sheet-here-refused`, 'here-toggle-problem');

      await page.getByTestId('join-area-search').fill(lang === 'bn' ? 'কাপাসিয়া' : 'Kapasia');
      await page.locator('[data-testid="join-area-result"][data-place-id="U-166"]').click({ timeout: 30_000 });
      await expect(page.getByTestId('join-passkey-offer')).toBeVisible({ timeout: 30_000 });
      expect(await account(await accountIdOf(name))).toMatchObject({ area_place_id: 'U-166', positions: 0, here_on: false });
    });

    test('sheet: "Keep my area where I am" on shows and follows the place, off deletes the position', async ({ page, context, baseURL }) => {
      const p = await point();
      await visitor(context, baseURL!, lang);
      await grant(context, baseURL!, p);
      const name = await joinToArea(page, lang);
      await page.getByTestId('here-switch').click();
      await expect(page.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
      const placeLine = page.getByTestId('here-toggle-place');
      await expect(placeLine).toContainText(lang === 'bn' ? p.upazilaBn : p.upazilaEn, { timeout: 30_000 });
      const id = await accountIdOf(name);
      expect(await account(id)).toMatchObject({ here_on: true, here_place_id: p.upazilaId, positions: 1 });
      expect(await follows(id)).toEqual([{ target_id: p.upazilaId, auto: true }]);
      await fits(page, 'join-sheet');
      await shot(page, `${lang}-06-sheet-here-on`, 'here-toggle-place');

      await page.getByTestId('here-switch').click();
      await expect(page.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
      await expect(page.getByTestId('here-toggle-line')).toHaveText(c(lang, 'position.here.off.deleted'));
      expect(await account(id)).toMatchObject({ here_on: false, here_place_id: null, positions: 0 });
      expect(await follows(id)).toEqual([]);
      await shot(page, `${lang}-07-sheet-here-off`, 'here-toggle-line');
      await noTrace(page, p);
    });

    test('/me: no area, chosen there by search; changed by "Where I am now"; the stored position shown and deleted', async ({ page, context, baseURL }) => {
      const p = await point();
      const me = await member(context, baseURL!, lang);
      await grant(context, baseURL!, p);
      await countReads(page);
      const seen = watch(page);
      await page.goto('/me');
      await expect(page.getByTestId('area-row')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('area-row-place')).toHaveText(c(lang, 'me.area.none'));
      await expect(page.getByTestId('position-state')).toHaveText(c(lang, 'me.position.none'));
      // Before any tap: deleting it turns "Keep my area where I am" off (C15 item 38).
      await expect(page.getByTestId('position-lead')).toHaveText(c(lang, 'me.position.lead'));
      expect(c(lang, 'me.position.lead')).toContain(c(lang, 'position.keepHere'));
      await expect(page.getByTestId('position-delete')).toHaveCount(0);
      await expect(page.getByTestId('here-toggle-lead')).toHaveText(c(lang, 'position.keepHere.lead'));
      expect(await reads(page)).toBe(0);
      await fits(page, 'me-area');
      await shot(page, `${lang}-08-me-no-area`, 'me-area');

      // The sheet's own chooser, loaded on the press.
      await page.getByTestId('area-row-change').click();
      await expect(page.getByTestId('join-area-search')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('where-i-am-lead')).toHaveText(c(lang, 'position.whereNow.lead'));
      // What "Where I am now" alone keeps, and where to delete it: on /me, the section below (C17 m13).
      await expect(page.getByTestId('where-i-am-kept')).toHaveText(c(lang, 'position.whereNow.kept.me'));
      await page.getByTestId('join-area-search').fill(lang === 'bn' ? 'কাপাসিয়া' : 'Kapasia');
      await expect(page.getByTestId('join-area-results')).toBeVisible({ timeout: 30_000 });
      await shot(page, `${lang}-09-me-chooser-search`, 'join-area-search');
      await page.locator('[data-testid="join-area-result"][data-place-id="U-166"]').click();
      await expect(page.getByTestId('area-row-place')).toHaveAttribute('data-place-id', 'U-166', { timeout: 30_000 });
      await expect(page.getByTestId('area-row-said')).toBeVisible();
      expect(await account(me.accountId)).toMatchObject({ area_place_id: 'U-166', positions: 0 });
      expect(await follows(me.accountId)).toEqual([{ target_id: 'U-166', auto: false }]);
      await shot(page, `${lang}-10-me-area-chosen`, 'me-area');

      await page.getByTestId('area-row-change').click();
      await page.getByTestId('where-i-am').click();
      await expect(page.getByTestId('where-i-am-placed')).toHaveAttribute('data-place-id', p.upazilaId, { timeout: 30_000 });
      await expect(page.getByTestId('where-i-am-stored')).toHaveText(c(lang, 'position.stored.me'));
      await shot(page, `${lang}-11-me-where-placed`, 'where-i-am-placed');
      await page.getByTestId('where-i-am-done').click();
      await expect(page.getByTestId('area-row-place')).toHaveAttribute('data-place-id', p.upazilaId, { timeout: 30_000 });
      // Stored, and when: never where.
      await expect(page.getByTestId('position-row')).toHaveAttribute('data-stored', 'true', { timeout: 30_000 });
      const state = await page.getByTestId('position-state').innerText();
      expect(state.startsWith(c(lang, 'me.position.stored').split('{when}')[0])).toBe(true);
      expect(state).not.toContain(lang === 'bn' ? p.unionBn : p.unionEn);
      await noTrace(page, p);
      for (const needle of [digits(p.lat), digits(p.lng)]) expect(seen.where(needle)).toEqual({ urls: [], bodies: [POSITION] });
      await fits(page, 'me-position');
      await shot(page, `${lang}-12-me-position-stored`, 'me-position');

      await page.getByTestId('position-delete').click();
      await expect(page.getByTestId('position-line')).toHaveText(c(lang, 'me.position.deleted'), { timeout: 30_000 });
      await expect(page.getByTestId('position-state')).toHaveText(c(lang, 'me.position.none'), { timeout: 30_000 });
      expect(await account(me.accountId)).toMatchObject({ positions: 0, here_on: false, area_place_id: p.upazilaId });
      await shot(page, `${lang}-13-me-position-deleted`, 'me-position');
    });

    test('/me: "Keep my area" from the server’s word; on, then the position deleted turns it off', async ({ page, context, baseURL }) => {
      const p = await point();
      const me = await member(context, baseURL!, lang, 'U-166');
      await grant(context, baseURL!, p);
      await page.goto('/me');
      await expect(page.getByTestId('area-row-place')).toHaveAttribute('data-place-id', 'U-166', { timeout: 30_000 });
      await page.getByTestId('here-switch').click();
      const upazila = lang === 'bn' ? `${p.upazilaBn} উপজেলা` : `${p.upazilaEn} Upazila`;
      await expect(page.getByTestId('here-toggle-place')).toHaveText(fill(c(lang, 'position.here.place'), { place: upazila }), { timeout: 30_000 });
      await expect(page.getByTestId('position-row')).toHaveAttribute('data-stored', 'true', { timeout: 30_000 });
      await shot(page, `${lang}-14-me-here-on`, 'here-toggle-place');

      // A reload: the switch says what the server says.
      await page.reload();
      await expect(page.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
      await expect(page.getByTestId('here-toggle-place')).toHaveText(fill(c(lang, 'position.here.now'), { place: upazila }));

      await page.getByTestId('position-delete').click();
      await expect(page.getByTestId('position-state')).toHaveText(c(lang, 'me.position.none'), { timeout: 30_000 });
      await expect(page.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
      expect(await account(me.accountId)).toMatchObject({ here_on: false, here_place_id: null, positions: 0, area_place_id: 'U-166' });
      // The `auto` follow went with it (this member's area was set without a follow).
      expect(await follows(me.accountId)).toEqual([]);
    });
  });
}

test('a member with "Keep my area" off, and a visitor: no read of the position and nothing sent on load', async ({ page, context, baseURL }) => {
  const p = await point();
  await grant(context, baseURL!, p);
  await countReads(page);
  const seen = watch(page);
  await visitor(context, baseURL!, 'en');
  await page.goto('/');
  await mapReady(page);
  await page.waitForTimeout(1500);
  expect(await reads(page)).toBe(0);
  await member(context, baseURL!, 'en');
  await page.goto('/me');
  await expect(page.getByTestId('area-row')).toBeVisible({ timeout: 30_000 });
  await page.goto('/');
  await mapReady(page);
  await page.waitForTimeout(1500);
  expect(await reads(page)).toBe(0);
  expect(seen.positions()).toHaveLength(0);
});

// What the sheet promises ("later on your account page too"), kept (C11 c review of C7).
test.describe('the sheet’s promises, kept on /me', () => {
  test('the area skipped in the sheet is chosen on /me; the passkey skipped is added from /me', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!, 'en');
    const name = await joinToArea(page, 'en');
    await expect(page.getByText(j('en', 'area.later'))).toBeVisible();
    await page.getByTestId('join-area-skip').click();
    await expect(page.getByTestId('join-passkey-offer')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(j('en', 'offer.later'))).toBeVisible();
    await page.getByTestId('join-passkey-skip').click();
    await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
    const id = await accountIdOf(name);
    expect(await account(id)).toMatchObject({ area_place_id: null, passkeys: 0 });

    await page.goto('/me');
    await expect(page.getByTestId('area-row-place')).toHaveText(c('en', 'me.area.none'), { timeout: 30_000 });
    await page.getByTestId('area-row-change').click();
    await page.getByTestId('join-area-search').fill('Kapasia');
    await page.locator('[data-testid="join-area-result"][data-place-id="U-166"]').click({ timeout: 30_000 });
    await expect(page.getByTestId('area-row-place')).toHaveAttribute('data-place-id', 'U-166', { timeout: 30_000 });
    expect(await account(id)).toMatchObject({ area_place_id: 'U-166' });

    // The passkey: the add button is there, and it adds one (Chrome's virtual authenticator).
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable', { enableUI: false });
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    await expect(page.getByTestId('add-passkey')).toBeVisible();
    await page.getByTestId('add-passkey').click();
    await expect(page.getByTestId('passkey')).toHaveCount(1, { timeout: 30_000 });
    expect(await account(id)).toMatchObject({ passkeys: 1 });
    await shot(page, 'en-15-me-promises-kept', 'me-area');
  });
});

test.describe('"Add Facebook" on /me', () => {
  const FAKE = `http://127.0.0.1:${process.env.E2E_FB_PORT}`;
  for (const lang of ['bn', 'en'] as const) {
    test(`a member adds Facebook and its row says Connected (${lang})`, async ({ page, context, baseURL, thirdParty }) => {
      const me = await member(context, baseURL!, lang);
      const fb = randomDetail('facebook');
      details.push({ way: 'facebook', detail: fb });
      await page.route(`${FAKE}/v27.0/dialog/oauth**`, (route) => {
        const url = new URL(route.request().url());
        url.searchParams.set('fake_user', fb);
        return route.continue({ url: url.href });
      });
      await page.goto('/me');
      const add = page.getByTestId('join-facebook');
      await expect(add).toHaveText(c(lang, 'me.way.add.facebook'), { timeout: 30_000 });
      await fits(page, 'ways-panel');
      await shot(page, `${lang}-16-me-add-facebook`, 'join-facebook');
      await add.click();
      await page.waitForURL(`${FAKE}/**`, { timeout: 30_000 });
      await page.getByTestId('fake-facebook-yes').click();
      await page.waitForURL((u) => u.origin === new URL(baseURL!).origin && u.pathname === '/me', { timeout: 30_000 });
      const row = page.locator('[data-testid="way"][data-way="facebook"]');
      await expect(row).toContainText(c(lang, 'me.way.connected'), { timeout: 30_000 });
      await expect(page.getByTestId('join-facebook')).toHaveCount(0);
      const [{ n }] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.account_way where account_id = ${me.accountId} and way = 'facebook'`;
      expect(n).toBe(1);
      await shot(page, `${lang}-17-me-facebook-connected`, 'ways-panel');
      // Only the fake was visited off the site.
      expect(thirdParty.filter((u) => !u.startsWith(`${FAKE}/`))).toEqual([]);
      thirdParty.length = 0;
    });
  }
});

// Card C15 item 37: two tabs of one member. "Keep my area" turned off, signing out or deleting the
// account in one tab stops the other tab's sender at once: it sends no further position (counted
// POSTs), not even one the server would refuse. Without BroadcastChannel the other tab asks the
// switch's state first (a GET with no position) and sends nothing either. These tests send their
// own network addresses (198.51.100.100–119).
test.describe('"keep" off in one tab stops the other tab (item 37)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');

  /** Metres north of a point (one degree of latitude is about 111,195 m). */
  const north = (p: Point, m: number) => ({ longitude: p.lng, latitude: p.lat + m / 111_195, accuracy: 15 });

  for (const how of ['switch', 'sign-out', 'delete', 'no-channel'] as const) {
    test(`${how}: the other tab sends nothing more`, async ({ page, context, baseURL }) => {
      const p = await point();
      const me = await e2eAccount({});
      made.push(me);
      details.push({ way: me.way, detail: me.detail });
      const ip = `198.51.100.${100 + Math.floor(Math.random() * 20)}`;
      await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
      await context.addCookies([{ ...me.cookie, url: baseURL! }, { name: 'lang', value: 'en', url: baseURL! }]);
      const on = await context.request.post('/api/auth/here', { headers: { 'sec-fetch-site': 'same-origin' }, data: { on: true } });
      expect(on.status()).toBe(200);
      await context.grantPermissions(['geolocation'], { origin: new URL(baseURL!).origin });
      await context.setGeolocation(north(p, 0));
      if (how === 'no-channel') await page.addInitScript(() => void delete (window as unknown as { BroadcastChannel?: unknown }).BroadcastChannel);
      await page.clock.install({ time: Date.now() });

      // The map tab: its sender sends the opening's position.
      const sent: Request[] = [];
      const asked: Request[] = [];
      page.on('request', (r) => {
        const path = new URL(r.url()).pathname;
        if (path === POSITION && r.method() === 'POST') sent.push(r);
        if (path === '/api/auth/here' && r.method() === 'GET') asked.push(r);
      });
      let answered = 0;
      page.on('response', (r) => void (new URL(r.url()).pathname === POSITION && r.request().method() === 'POST' && answered++));
      await page.goto('/');
      await expect.poll(() => answered, { timeout: 30_000 }).toBe(1);
      await page.waitForTimeout(500);

      // The other tab: /me.
      const other = await context.newPage();
      await other.goto('/me');
      if (how === 'switch' || how === 'no-channel') {
        await expect(other.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
        await other.getByTestId('here-switch').click();
        await expect(other.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
      } else if (how === 'sign-out') {
        await other.getByTestId('signout').click();
        await expect(other.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
      } else {
        await other.getByTestId('delete-open').click();
        await other.getByTestId('delete-confirm').click();
        await expect(other.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
      }
      await other.close();

      // The phone moves 300 m; two minutes pass on the map tab: nothing more is sent.
      await context.setGeolocation(north(p, 300));
      await page.clock.fastForward('01:05');
      await page.waitForTimeout(1_000);
      await page.clock.fastForward('01:05');
      await page.waitForTimeout(1_500);
      expect(sent).toHaveLength(1);
      if (how === 'no-channel') {
        expect(asked.length).toBeGreaterThan(0);
        expect(asked.every((r) => r.postData() === null && !r.url().includes(String(p.lat).slice(0, 6)))).toBe(true);
      }
      const [{ positions }] = await e2eDb()<{ positions: number }[]>`select count(*)::int as positions from app.member_position where account_id = ${me.accountId}`;
      // Off and deletion delete the stored position; signing out only stops the sending (the rule).
      expect(positions).toBe(how === 'sign-out' ? 1 : 0);
    });
  }
});

// C15 fix round, point 1: two devices of one member (two browser contexts: separate storage, no
// shared channel). "Keep" turned off on one: the other, moved more than 250 m with its minute
// passed, asks the switch (one GET, no position) and sends no position at all.
test.describe('"keep" off on one device stops the other device (item 37, fix round)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');
  const north = (p: Point, m: number) => ({ longitude: p.lng, latitude: p.lat + m / 111_195, accuracy: 15 });

  test('the other device sends nothing more: zero POSTs, one GET', async ({ page, context, browser, baseURL }) => {
    const p = await point();
    const me = await e2eAccount({});
    made.push(me);
    details.push({ way: me.way, detail: me.detail });
    const ip = `198.51.100.${100 + Math.floor(Math.random() * 20)}`;
    const own = { 'sec-fetch-site': 'same-origin' };
    // Device one: the fixture's context. Device two: a context of its own, through the preview gate.
    const second = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      expect((await second.request.get(`${baseURL}/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 })).status()).toBe(303);
      for (const ctx of [context, second]) {
        await ctx.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
        await ctx.addCookies([{ ...me.cookie, url: baseURL! }, { name: 'lang', value: 'en', url: baseURL! }]);
        await ctx.grantPermissions(['geolocation'], { origin: new URL(baseURL!).origin });
        await ctx.setGeolocation(north(p, 0));
      }
      expect((await context.request.post('/api/auth/here', { headers: own, data: { on: true } })).status()).toBe(200);

      const other = await second.newPage();
      await other.clock.install({ time: Date.now() });
      const sent: Request[] = [];
      const asked: Request[] = [];
      let answered = 0;
      other.on('request', (r) => {
        const path = new URL(r.url()).pathname;
        if (path === POSITION && r.method() === 'POST') sent.push(r);
        if (path === '/api/auth/here' && r.method() === 'GET') asked.push(r);
      });
      other.on('response', (r) => void (new URL(r.url()).pathname === POSITION && r.request().method() === 'POST' && answered++));
      await other.goto('/');
      await expect.poll(() => answered, { timeout: 30_000 }).toBe(1);
      await other.waitForTimeout(500);
      const sentBefore = sent.length;
      const askedBefore = asked.length;

      // Device one turns it off on /me.
      await page.goto('/me');
      await expect(page.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
      await page.getByTestId('here-switch').click();
      await expect(page.getByTestId('here-switch')).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });

      // Device two moves 300 m and its minute passes.
      await second.setGeolocation(north(p, 300));
      await other.clock.fastForward('01:05');
      await expect.poll(() => asked.length - askedBefore, { timeout: 15_000 }).toBe(1);
      await other.waitForTimeout(1_500);
      await other.clock.fastForward('01:05');
      await other.waitForTimeout(1_500);
      expect(sent.length - sentBefore).toBe(0);
      expect(asked.length - askedBefore).toBe(1);
      expect(asked.every((r) => r.postData() === null)).toBe(true);
      const [{ positions }] = await e2eDb()<{ positions: number }[]>`select count(*)::int as positions from app.member_position where account_id = ${me.accountId}`;
      expect(positions).toBe(0);
    } finally {
      await second.close();
    }
  });
});
