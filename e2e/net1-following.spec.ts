import { expect, SCREENSHOTS, test } from './fixtures';

// Network step 1, A19 (docs/specs/network-1-pages-feed/SPEC.md §4): an office can be followed, and
// the Following page lists it with its new tenders and newly signed contracts. The follow is put in
// the device store directly, as a Follow tap would leave it (the office page's button exists only
// with the switch on: card C4, e2e/net1-pages.spec.ts). Runs with the network switch off or on.

const STORE = 'dm-follow-v1';
const KAPASIA = '/place/gazipur-kapasia';

interface OfficeAnswer {
  kind: 'office';
  id: string;
  found: boolean;
  office: { officeId: string; name: string };
  ids: string[];
  news: { itemId: string; card: { recordId: string } }[];
}

test.describe('network step 1: a followed office', () => {
  test('shows in the Offices group with what is new', async ({ page, baseURL }, info) => {
    test.slow();
    // Offices that buy works in Kapasia, from its page; the first with something in the last 180 days.
    await page.goto(KAPASIA);
    const links = page.locator('[data-testid=top-offices] a[href^="/office/"]');
    await expect(links.first()).toBeAttached();
    const officeIds = await links.evaluateAll((as) => as.map((a) => a.getAttribute('href')!.split('/office/')[1]));
    let office: OfficeAnswer | null = null;
    for (const id of officeIds) {
      const answer = await page.request.post('/api/follow/updates', {
        headers: { origin: new URL(baseURL!).origin },
        data: { items: [{ kind: 'office', id, since: '2020-01-01T00:00:00Z' }] },
      });
      expect(answer.status()).toBe(200);
      const item = (await answer.json()).items[0] as OfficeAnswer;
      expect(item).toMatchObject({ kind: 'office', id, found: true });
      if (item.ids.length > 0) {
        office = item;
        break;
      }
    }
    test.skip(!office, 'no office of Kapasia has a tender or contract in the last 180 days');
    const { id, ids, news } = office!;
    const newest = ids[0];

    // Followed a week ago; at the last visit everything but the newest was seen.
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    await page.evaluate(
      ({ key, id, seen, weekAgo }) => {
        localStorage.setItem(
          key,
          JSON.stringify({
            v: 1,
            items: [{ kind: 'office', id, since: weekAgo }],
            seen: { [`office:${id}`]: { at: weekAgo, ids: seen } },
            sync: false,
            pending: [],
            lastVisit: weekAgo,
          }),
        );
      },
      { key: STORE, id, seen: ids.slice(1), weekAgo },
    );

    await page.goto('/following');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    const section = page.locator('[data-section=office]');
    await expect(section.getByRole('heading', { level: 2 })).toContainText('অফিস');
    const item = section.getByTestId('followed-office');
    await expect(item).toHaveCount(1);
    await expect(item).toHaveAttribute('data-follow-id', id);
    await expect(item).toHaveAttribute('data-new', '');
    // The office's own heading (the work card below has its own) leads to the office page.
    await expect(item.getByRole('heading', { level: 3 }).first().getByRole('link')).toHaveAttribute('href', `/office/${id}`);
    await expect(item).toContainText(/মোট কাজ: [০-৯][০-৯,]*টি/);
    await expect(item.getByTestId('news-line')).toHaveText(newest.startsWith('tender:') ? 'নতুন১টি নতুন টেন্ডার' : 'নতুন১টি নতুন চুক্তি');
    await expect(item.getByTestId('work-card')).toHaveCount(1);
    await expect(item.getByTestId('work-card').locator('a').first()).toHaveAttribute('href', `/w/${encodeURIComponent(news[0].card.recordId)}`);
    await expect(page.getByTestId('following-status')).toContainText('নতুন: ১টি');
    await page.screenshot({ path: `${SCREENSHOTS}/net1-following-office-bn-${info.project.name}.png`, fullPage: true });

    // In English the group and the news say the same.
    await page.goto('/following?lang=en');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    await expect(section.getByRole('heading', { level: 2 })).toContainText('Offices');
    await expect(item.getByTestId('news-line')).toHaveText(newest.startsWith('tender:') ? 'New1 new tender' : 'New1 new contract');
    await expect(item).toContainText(/\d[\d,]* works? in all/);

    // The office page offers to follow the office only in the switched-on header (card C4).
    await page.goto(`/office/${id}`);
    await expect(page.locator('main')).toBeVisible();
    const on = (await page.getByTestId('page-header').count()) > 0;
    await expect(page.locator('[data-testid=follow-button][data-follow-kind=office]')).toHaveCount(on ? 1 : 0);
  });
});
