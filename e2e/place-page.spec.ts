import type { Locator, Page } from '@playwright/test';
import { expect, fullPageScreenshot, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// The place page (docs/SPEC.md §4) on real data. Place ids are the warehouse's stable area ids:
// U-166 Kapasia upazila, D-20 Gazipur district, DIV-3 Dhaka division, UN-3485 Rayed union of Kapasia.

const KAPASIA = '/place/gazipur-kapasia';

/** "২,৪৮২" or "2,482" → 2482. */
function readNumber(text: string | null): number {
  const ascii = (text ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[^0-9]/g, '');
  return Number(ascii);
}

async function numbersIn(rows: Locator, cell: string): Promise<number[]> {
  return (await rows.locator(cell).allTextContents()).map(readNumber);
}

async function statValue(page: Page, label: string): Promise<number> {
  const block = page.getByTestId('place-key-numbers').locator('div', { has: page.getByText(label, { exact: true }) }).last();
  return readNumber(await block.locator('.num').first().textContent());
}

test.describe('place page', () => {
  test('an upazila is summed up, and its figures agree with each other', async ({ page }) => {
    await page.goto(KAPASIA);
    const article = page.getByTestId('place-page');
    await expect(article).toHaveAttribute('data-tier', 'upazila');
    expect((await page.getByRole('heading', { level: 1 }).textContent())?.normalize('NFC')).toBe('কাপাসিয়া উপজেলা'.normalize('NFC'));
    await expect(page.getByTestId('locator-map').locator('[data-place="U-166"]')).toHaveAttribute('fill', 'var(--accent)');

    const total = await statValue(page, 'সব মিলিয়ে কাজ');
    expect(total).toBeGreaterThan(1000);
    // Every work is at exactly one stage, and has exactly one most exact place here.
    const stages = await numbersIn(page.locator('[data-testid=stage-breakdown] li'), '.num:not(.text-muted)');
    expect(stages.reduce((a, b) => a + b, 0)).toBe(total);
    const precision = await numbersIn(page.locator('[data-testid=precision-breakdown] li'), '.num:not(.text-muted)');
    expect(precision.reduce((a, b) => a + b, 0)).toBe(total);
    // The honest line under the numbers and the one in its section say the same.
    const vague = (await page.getByTestId('vague-line').textContent())!.split('—')[0];
    await expect(page.getByTestId('precision-statement').locator('p').first()).toContainText(vague.trim());

    // Per person: this place, the middle upazila of the district and of the country; its rank.
    await expect(page.locator('#per-person dl > div')).toHaveCount(3);
    await expect(page.getByTestId('rank-sentence')).toContainText('গাজীপুর জেলার');

    // The firms and offices stream in after the page.
    await expect(page.getByTestId('top-firms').locator('li')).toHaveCount(5);
    await expect(page.getByTestId('top-offices').locator('li').first()).toBeVisible();
  });

  test('open tenders, a stage, a type and a year lead to the works', async ({ page }) => {
    await page.goto(KAPASIA);
    await page.getByTestId('open-tenders-link').click();
    await expect(page).toHaveURL(/#feed-tender_open$/);
    await expect(page.locator('#feed-tender_open')).toBeInViewport();

    await page.locator('[data-testid=stage-breakdown] li[data-stage=completed] a').click();
    await expect(page).toHaveURL(/\?stage=completed#works$/);
    await expect(page.getByTestId('feed-filter')).toContainText('কাজ শেষ');
    const sections = await page.locator('[data-testid=feed] [data-section]').evaluateAll((els) => els.map((el) => el.getAttribute('data-section')));
    expect(sections[0]).toBe('completed');
    for (const stage of await page.locator('[data-section=completed] [data-testid=work-card]').evaluateAll((els) => els.map((el) => el.getAttribute('data-stage')))) {
      expect(stage).toBe('completed');
    }
    // The figures above stay those of the whole place.
    await expect(page.getByTestId('stage-breakdown').locator('li')).not.toHaveCount(1);
    await page.getByTestId('feed-filter-clear').click();
    await expect(page).toHaveURL(new RegExp(`${KAPASIA}#works$`));
    await expect(page.getByTestId('feed-filter')).toHaveCount(0);

    await page.getByTestId('type-bars').locator('li').first().getByRole('link').click();
    await expect(page).toHaveURL(/\?type=road#works$/);
    await expect(page.getByTestId('feed-filter')).toContainText('রাস্তা');

    await page.goto(KAPASIA);
    await page.getByTestId('year-link').click();
    await expect(page).toHaveURL(/\?fy=\d{4}-\d{2}#works$/);
    await expect(page.getByTestId('feed-filter')).toContainText('অর্থবছর');
  });

  // Review rounds 1-2 (9 Dec 2026): Tentulia's "Planned 106" did not say most were years old with no tender.
  test('the stages say how many planned works have had no tender or news since', async ({ page }) => {
    await page.goto('/place/U-437');
    const stale = page.getByTestId('stages-stale');
    await expect(stale).toBeVisible();
    const [planned, old] = ((await stale.textContent()) ?? '').match(/[০-৯,]+/g)!.map((n) => readNumber(n));
    expect(old).toBeGreaterThan(0);
    expect(old).toBeLessThanOrEqual(planned);
  });

  test('the year chart is chosen by tap, pointer or keys, and its table has every number', async ({ page }) => {
    await page.goto(KAPASIA);
    const chart = page.getByTestId('year-chart');
    const readout = chart.getByTestId('year-readout');
    const pinned = await readout.getAttribute('data-year');
    expect(pinned).toMatch(/^\d{4}-\d{2}$/);
    // The default is the last complete fiscal year, the one per-person figures use.
    await expect(chart.locator(`[role=radio][aria-checked=true]`)).toHaveAttribute('data-year', pinned!);

    const radios = chart.locator('[role=radio]');
    const count = await radios.count();
    expect(count).toBeGreaterThan(5);
    await radios.first().click();
    await expect(readout).toHaveAttribute('data-year', (await radios.first().getAttribute('data-year'))!);
    await page.keyboard.press('End');
    await expect(readout).toHaveAttribute('data-year', (await radios.last().getAttribute('data-year'))!);
    await expect(radios.last()).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(readout).toHaveAttribute('data-year', (await radios.nth(count - 2).getAttribute('data-year'))!);

    await chart.locator('[data-measure-button=n]').click();
    await expect(chart).toHaveAttribute('data-measure', 'n');
    await expect(readout.locator('p').nth(1)).toContainText('টি কাজ');

    await chart.getByText('সংখ্যাগুলো সারণিতে দেখুন').click();
    const rows = chart.locator('table tbody tr');
    expect(await rows.count()).toBeGreaterThanOrEqual(count);
    const tableTotal = (await numbersIn(rows, 'td:first-of-type')).reduce((a, b) => a + b, 0);
    expect(tableTotal).toBe(await statValue(page, 'সব মিলিয়ে কাজ'));
  });

  test('the places inside are on a map and in a list, each leading to its page', async ({ page }) => {
    await page.goto('/place/D-20');
    const list = page.getByTestId('inside-list');
    await expect(list.locator('[data-tier=upazila] li')).toHaveCount(5);
    await expect(list.locator('[data-tier=city_corporation] li')).toHaveCount(1);
    const map = page.getByTestId('inside-map');
    const shapes = map.locator('path[data-place]');
    expect(await shapes.count()).toBeGreaterThanOrEqual(5);
    // The city corporation has no population: no per-person figure, hatched, and said so.
    await expect(map.locator('path[data-place=CC-gazipur]')).toHaveAttribute('fill', /^url\(#/);
    await expect(map.getByTestId('map-ramp')).toBeVisible();
    // The list ranks as the data ranks: per person, highest first.
    const values = await numbersIn(list.locator('[data-tier=upazila] li'), '.num.font-semibold');
    expect(values).toEqual([...values].sort((a, b) => b - a));
    await list.locator('[data-tier=upazila] li').nth(1).getByRole('link').click();
    await expect(page.getByTestId('place-page')).toHaveAttribute('data-tier', 'upazila');
  });

  test('the country, a division and a union say what they can', async ({ page }) => {
    await page.goto('/place/BD');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('বাংলাদেশ');
    await expect(page.getByTestId('locator-map')).toHaveCount(0);
    await expect(page.locator('[data-testid=precision-breakdown] li[data-precision="6"]')).toBeVisible();
    await expect(page.getByTestId('inside-list').locator('li')).toHaveCount(8);
    await expect(page.getByTestId('top-firms').locator('li')).toHaveCount(5);

    await page.goto('/place/DIV-3');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('ঢাকা বিভাগ');
    // A division's parent is the country: one middle, not two of the same figure.
    await expect(page.locator('#per-person dl > div')).toHaveCount(2);
    await expect(page.getByTestId('top-offices').locator('li')).toHaveCount(5, { timeout: 60_000 });

    await page.goto('/place/UN-3485');
    await expect(page.getByTestId('place-page')).toHaveAttribute('data-tier', 'union');
    await expect(page.locator('#per-person')).toContainText('জনসংখ্যা প্রকাশিত নয়');
    await expect(page.getByTestId('inside-list')).toHaveCount(0);
    // Works known only for the upazila and the district are said to be left out, not hidden.
    await expect(page.getByTestId('precision-statement').locator('p')).toHaveCount(3);
  });

  test('English is a full translation, with Open Graph tags', async ({ page }) => {
    await page.goto(`${KAPASIA}?lang=en`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kapasia Upazila');
    await expect(page.locator('#stages')).toContainText('Completion not published');
    await expect(page.getByTestId('rank-sentence')).toContainText(/^\d+(st|nd|rd|th) of \d+ upazilas in Gazipur District/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Kapasia Upazila');
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /^Kapasia Upazila: [\d,]+ works, worth Tk/);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', /\/place\/gazipur-kapasia$/);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /\/place\/gazipur-kapasia$/);
    // The share card is the link preview's picture, in the page's language.
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/api\/card\/place\/U-\d+\?lang=en$/);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    // No Bangla words left in the figures.
    const text = await page.locator('main').evaluate((el) => {
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[data-testid=feed]').forEach((n) => n.remove());
      return clone.innerText;
    });
    expect(text).not.toMatch(/[ঀ-৿]/);
  });

  // Review round 5: "4th of 12 upazilas … by value per person" counted Madhyanagar, which has no
  // population figure. The 11 with one are ranked, and the other is mentioned.
  test('a rank per person counts only the places with a population, and says which are left out', async ({ page }) => {
    await page.goto('/place/sunamganj-bishwambharpur?lang=en');
    const section = page.locator('#per-person');
    await expect(section).toContainText(/of 11 upazilas in Sunamganj District, by value per person/);
    await expect(section).toContainText('1 more without a 2022 population figure');
  });

  // Review round 7: rank() put every union at Tk 0 in Raipur second, after the one with money.
  // (Keroa, the first example, has had a work with a value since round 2 read the coordinates its
  // title gives, C-120543; Sonapur has none.)
  test('a place with no value in the year is not ranked, and says so', async ({ page }) => {
    await page.goto('/place/lakshmipur-raipur-sonapur?lang=en');
    const sentence = page.getByTestId('rank-sentence');
    await expect(sentence).toContainText(/^No works with a value in fiscal year \d{4}-\d{2}, so it is not ranked among the \d+ unions in Raipur Upazila\./);
    await expect(sentence).not.toContainText('2nd');
  });

  test('a phone page does not scroll sideways', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
    // English too (review round 4: "Tk 12.3 lakh crore" ran out of the stats card on /place/BD).
    for (const path of [KAPASIA, '/place/D-20', '/place/BD', '/place/UN-3485', '/place/BD?lang=en', '/place/D-20?lang=en']) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), path).toBe(true);
    }
  });
});

test.describe('screenshots', () => {
  test('place pages, both languages and themes', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const path of [KAPASIA, '/place/D-20']) {
      for (const lang of ['bn', 'en'] as const) {
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(`${path}?lang=${lang}`);
          await page.getByTestId('top-firms').waitFor();
          await page.evaluate(() => document.fonts.ready);
          const name = `${path.replace(/\W+/g, '-').replace(/^-/, '')}-${lang}-${scheme}-${device}${PRODUCTION ? '-prod' : ''}`;
          await page.screenshot({ path: `${SCREENSHOTS}/${name}.png` });
          await page.locator('#works').evaluate((el) => el.remove());
          await fullPageScreenshot(page, `${SCREENSHOTS}/${name}-full.png`);
        }
      }
    }
  });
});
