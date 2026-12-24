import type { APIRequestContext, Page } from '@playwright/test';
import { expect, mapReady, OWN_PAGE, SCREENSHOTS, test } from './fixtures';
import { testIp } from '../src/lib/contrib/testing/e2e';

// Network step 1, card C3 (docs/specs/network-1-pages-feed/SPEC.md A1, A2, A4, A6, A8–A12): the
// feed pane. Runs with E2E_NET1=1 (the switch on). The places are found from the live answers, so
// a new day's data does not break the checks; a check whose data is missing today is skipped and
// says why.

const PLACE = 'U-166'; // Kapasia upazila: tenders and contracts most days
const STORE = 'dm-follow-v1';
const SHOTS = process.env.E2E_SHOTS ?? SCREENSHOTS;

const phoneOnly = () => test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'the panes are a phone’s');

interface Item {
  type: 'event' | 'fold';
  event: 'tender' | 'signed' | 'due';
  date: string;
  officeId: string | null;
  card?: { recordId: string; firm: unknown };
  n?: number;
}
interface Answer {
  items: Item[];
  nextCursor: string | null;
  thin?: true;
  wider?: string | null;
  fallback?: Answer;
  place: { placeId: string };
}

async function now(request: APIRequestContext, query: string): Promise<Answer> {
  const res = await request.get(`/api/now?${query}`, { headers: { ...OWN_PAGE, 'x-real-ip': testIp() } });
  expect(res.status(), query).toBe(200);
  return (await res.json()) as Answer;
}

async function openFeed(page: Page, query: string) {
  await page.goto(`/${query}`);
  await mapReady(page);
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
  await page.getByTestId('rail-stories').click();
  await nowReady(page);
}

async function nowReady(page: Page) {
  await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

async function follow(page: Page, items: { kind: string; id: string }[]) {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  await page.evaluate(
    ({ key, items, since }) => {
      localStorage.setItem(key, JSON.stringify({ v: 1, items: items.map((i) => ({ ...i, since })), seen: {}, sync: false, pending: [], lastVisit: since }));
    },
    { key: STORE, items, since },
  );
}

// Bangla text in the page and in this file may differ in Unicode form (য় as one or two code points).
const nfc = (s: string | null | undefined) => (s ?? '').normalize('NFC');
const headingOf = (page: Page) => page.getByTestId('now-heading').textContent().then(nfc);

const shot = (page: Page, name: string, lang: string) => page.screenshot({ path: `${SHOTS}/net1-c3-${name}-${lang}.png` });

test.describe('network step 1: the feed pane', () => {
  phoneOnly();

  test('A1/A2: the rail says ফিড, one tap opens Now, All works is today’s list, Back returns to the map', async ({ page }) => {
    await page.goto(`/?place=${PLACE}`);
    await mapReady(page);
    await expect(page.getByTestId('rail-stories')).toContainText('ফিড');
    await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
    await page.getByTestId('rail-stories').click();
    await expect.poll(() => page.getByTestId('panes').getAttribute('data-pane')).toBe('stories');
    await nowReady(page);

    const tabs = page.getByTestId('feed-tabs').getByRole('tab');
    await expect(tabs).toHaveText(['এখন', 'সব কাজ']);
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');

    // All works: the stories pane as it is with the switch off, the same cards in the same order.
    const list = await page.request.get(`/api/stories?place=${PLACE}`, { headers: OWN_PAGE });
    const feed = (await list.json()) as { sections: { items: { recordId: string }[] }[] };
    const expected = feed.sections.flatMap((s) => s.items.map((w) => w.recordId));
    await tabs.nth(1).click();
    await expect(page.getByTestId('stories-pane')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
    await expect(page.getByTestId('now-view')).toBeHidden();
    const shown = await page.getByTestId('stories-pane').getByTestId('story-card').evaluateAll((cards) => cards.map((c) => c.getAttribute('data-record-id')));
    expect(shown).toEqual(expected);
    await tabs.first().click();
    await expect(page.getByTestId('now-view')).toBeVisible();

    await page.goBack();
    await expect.poll(() => page.getByTestId('panes').getAttribute('data-pane')).toBe('map');
  });

  test('A4/A6/A8: each item is a plain sentence with its date, place and badge, money and its kind, office, firm; a tap opens the story', async ({ page }) => {
    const answer = await now(page.request, `place=${PLACE}`);
    const events = answer.items.filter((i) => i.type === 'event');
    test.skip(events.length === 0, 'Kapasia has nothing new in 30 days today');

    for (const lang of ['bn', 'en'] as const) {
      await openFeed(page, `?place=${PLACE}${lang === 'en' ? '&lang=en' : ''}`);
      // The heading names the place; the default reach is the upazila; a union is not offered (the map is on the upazila).
      await expect.poll(() => headingOf(page)).toContain(nfc(lang === 'bn' ? 'কাপাসিয়া' : 'Kapasia'));
      const reach = page.getByTestId('reach-row');
      await expect(reach.getByRole('radio', { checked: true })).toHaveText(lang === 'bn' ? 'উপজেলা' : 'Upazila');
      await expect(reach.getByRole('radio')).toHaveText(lang === 'bn' ? ['উপজেলা', 'জেলা', 'সারা দেশ'] : ['Upazila', 'District', 'Country']);
      await expect(page.getByTestId('now-item')).toHaveCount(events.length);
      await shot(page, 'now', lang);
    }

    const first = page.getByTestId('now-item').first();
    await expect(first.getByTestId('now-item-kind')).toHaveText(/New tender|Contract signed|End date passed/);
    await expect(first.getByTestId('now-item-say')).toHaveText(/\d{4}\.$/);
    await expect(first.getByTestId('now-item-place')).not.toBeEmpty();
    await expect(first.getByTestId('now-item-place').locator('[data-precision]')).toHaveCount(1);
    await expect(first.getByTestId('now-item-money')).toContainText(/estimate|contract/i);
    await expect(first.getByTestId('now-item-office')).toBeVisible();
    await expect(first.getByTestId('follow-button')).toBeVisible();
    await expect(first.getByTestId('share-button')).toBeVisible();
    const signed = page.locator('[data-testid="now-item"][data-event="signed"]');
    if ((await signed.count()) > 0) await expect(signed.first().getByTestId('now-item-firm')).toBeVisible();
    // No item says late, delayed, failed or abandoned (A6).
    await expect(page.getByTestId('now-view')).not.toContainText(/\b(late|delay\w*|fail\w*|abandon\w*|overdue)\b/i);

    const rid = await first.getAttribute('data-record-id');
    await first.getByTestId('now-item-link').click();
    await expect(page.getByTestId('story-view')).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(new RegExp(`/s/${rid}`));
  });

  test('A6: an end date that has passed is said neutrally', async ({ page }) => {
    // The upazila with the most end dates passed in the last 30 days, found from the answers.
    let place: string | null = null;
    for (const p of ['U-276', 'U-364', 'U-297', PLACE]) {
      const a = await now(page.request, `place=${p}`);
      if (a.items.some((i) => i.type === 'event' && i.event === 'due')) {
        place = p;
        break;
      }
    }
    test.skip(!place, 'no end date passed in the last 30 days in the places tried');
    await openFeed(page, `?place=${place}`);
    const due = page.locator('[data-testid="now-item"][data-event="due"]').first();
    await expect(due.getByTestId('now-item-kind')).toHaveText('শেষের তারিখ পার');
    await expect(due.getByTestId('now-item-say')).toHaveText(/^চুক্তিতে কাজ শেষ হওয়ার তারিখ ছিল .+। নথিতে কাজ শেষ হওয়ার খবর নেই।$/);
    await expect(page.getByTestId('now-view')).not.toContainText(/দেরি|বিলম্ব|ব্যর্থ|পরিত্যক্ত/);
  });

  test('A8/A10: the district reach widens the feed and its heading; a fold opens in place', async ({ page }) => {
    const district = await now(page.request, `place=${PLACE}&reach=district`);
    const folds = district.items.filter((i) => i.type === 'fold');
    test.skip(folds.length === 0, 'no office of the district had more than 3 events on one day');

    for (const lang of ['bn', 'en'] as const) {
      await openFeed(page, `?place=${PLACE}${lang === 'en' ? '&lang=en' : ''}`);
      await page.getByTestId('reach-row').getByRole('radio', { name: lang === 'bn' ? 'জেলা' : 'District', exact: true }).click();
      await nowReady(page);
      await expect.poll(() => headingOf(page)).toContain(nfc(lang === 'bn' ? 'গাজীপুর' : 'Gazipur'));
      const fold = page.getByTestId('now-fold').first();
      await expect(fold).toBeVisible();
      await fold.getByTestId('now-fold-open').click();
      await expect(fold.getByTestId('now-item').first()).toBeVisible({ timeout: 30_000 });
      expect(await fold.getByTestId('now-item').count()).toBe(Math.min(folds[0].n!, 50));
      await fold.scrollIntoViewIfNeeded();
      await shot(page, 'fold-open', lang);
      await fold.getByTestId('now-fold-close').click();
      await expect(fold.getByTestId('now-item')).toHaveCount(0);
    }
  });

  test('A9: when the 30 days run out, Older goes back to 180 days', async ({ page }) => {
    const first = await now(page.request, `place=${PLACE}`);
    test.skip(first.nextCursor !== null, 'Kapasia has more than one page in 30 days today; Older comes after Show more');
    const older = await now(page.request, `place=${PLACE}&older=1`);
    test.skip(older.items.length === 0, 'nothing older in 180 days');
    await openFeed(page, `?place=${PLACE}`);
    const before = await page.getByTestId('now-item').count();
    await page.getByTestId('now-older').click();
    await expect(page.getByTestId('now-older-heading')).toBeVisible();
    await expect.poll(() => page.getByTestId('now-item').count(), { timeout: 30_000 }).toBeGreaterThan(before);
  });

  test('A11: a thin feed says so in one line and offers the wider reach, never an empty screen', async ({ page }) => {
    let union: string | null = null;
    for (const u of ['UN-3479', 'UN-3480', 'UN-3481', 'UN-3482']) {
      const a = await now(page.request, `place=${u}&reach=union`);
      if (a.thin) {
        union = u;
        break;
      }
    }
    test.skip(!union, 'every union tried has 5 or more events in 30 days');

    for (const lang of ['bn', 'en'] as const) {
      await openFeed(page, `?place=${union}${lang === 'en' ? '&lang=en' : ''}`);
      // On a union the row offers the union; the default is still the upazila.
      const reach = page.getByTestId('reach-row');
      await expect(reach.getByRole('radio', { checked: true })).toHaveText(lang === 'bn' ? 'উপজেলা' : 'Upazila');
      await reach.getByRole('radio', { name: lang === 'bn' ? 'ইউনিয়ন' : 'Union', exact: true }).click();
      await nowReady(page);
      await expect(page.getByTestId('now-thin')).toHaveText(lang === 'bn' ? 'এই এলাকায় গত ৩০ দিনে নথিতে নতুন কিছু কম।' : 'The record has little that is new here in the last 30 days.');
      await expect(page.getByTestId('now-wider')).toBeVisible();
      // Something to read under the line: the place's own few, or the wider area's.
      expect(await page.getByTestId('now-item').count()).toBeGreaterThan(0);
      await shot(page, 'thin', lang);
    }
    await page.getByTestId('now-wider').click();
    await nowReady(page);
    await expect(page.getByTestId('reach-row').getByRole('radio', { checked: true })).toHaveText('Upazila');
  });

  test('A12: Following with nothing followed leads to Pages to follow', async ({ page }) => {
    for (const lang of ['bn', 'en'] as const) {
      await openFeed(page, `?place=${PLACE}${lang === 'en' ? '&lang=en' : ''}`);
      await page.getByTestId('now-following-chip').click();
      const empty = page.getByTestId('now-following-empty');
      await expect(empty).toBeVisible();
      await expect(empty.getByRole('heading')).toHaveText(lang === 'bn' ? 'অনুসরণ করার পাতা' : 'Pages to follow');
      await expect(page.getByTestId('now-item')).toHaveCount(0);
      await shot(page, 'following-empty', lang);
    }
  });

  test('A12: a followed office marks its items, and Following shows only them', async ({ page }) => {
    const answer = await now(page.request, `place=${PLACE}`);
    const office = answer.items.find((i) => i.type === 'event' && i.officeId)?.officeId ?? null;
    test.skip(!office, 'no event in Kapasia names its office today');

    await page.goto(`/?place=${PLACE}`);
    await follow(page, [{ kind: 'office', id: office! }]);
    for (const lang of ['bn', 'en'] as const) {
      await openFeed(page, `?place=${PLACE}${lang === 'en' ? '&lang=en' : ''}`);
      const marked = page.locator(`[data-testid="now-item"][data-office-id="${office}"]`);
      await expect(marked.first().getByTestId('now-mark')).toHaveText(lang === 'bn' ? 'আপনি অনুসরণ করেন' : 'You follow');
      const other = page.locator(`[data-testid="now-item"]:not([data-office-id="${office}"])`);
      if ((await other.count()) > 0) await expect(other.first().getByTestId('now-mark')).toHaveCount(0);

      await page.getByTestId('now-following-chip').click();
      await nowReady(page);
      await expect.poll(() => headingOf(page)).toBe(nfc(lang === 'bn' ? 'আপনি যা অনুসরণ করেন, তাতে নতুন যা হলো' : 'New in what you follow'));
      await expect(page.getByTestId('now-item').first()).toBeVisible();
      const offices = await page.locator('[data-testid="now-item"], [data-testid="now-fold"]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-office-id')))]);
      expect(offices).toEqual([office]);
      await expect(page.getByTestId('now-mark').first()).toBeVisible();
      await shot(page, 'following', lang);
    }
  });
});
