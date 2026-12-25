import { closeE2eDb } from '../src/lib/contrib/testing/e2e';
import type { Locator } from '@playwright/test';
import { expect, SCREENSHOTS, test, writeAboutFixture, type AboutWork } from './fixtures';

// "About here" switched on (E2E_ABOUT=1, playwright.config.ts): what the work page, the map's preview
// and the story say of a work with a marker (docs/specs/about-here, A4's words, A7, A9 and A11's texts).

const SAYS = {
  bn: {
    name: 'প্রায় এখানে',
    notExact: 'প্রায় এখানে, ঠিক এখানে নয়',
    notChecked: 'মাঠে যাচাই করা হয়নি',
    union: 'এই ইউনিয়নের কোথাও',
    institution: 'বানানো প্রতিষ্ঠান',
    how: 'দুটি আলাদা যন্ত্র-পাঠে',
    ask: 'ঠিক জায়গাটি জানেন? দেখিয়ে দিন',
    wrong: 'প্রতিষ্ঠানটি ভুল? জানান',
    credit: { nsdi: 'বাংলাদেশ জরিপ অধিদপ্তর (এনএসডিআই)', osm: '© OpenStreetMap', dghs_loc: 'স্বাস্থ্য অধিদপ্তর (ডিজিএইচএস)' },
    short: { nsdi: 'এনএসডিআই', osm: 'ওপেনস্ট্রিটম্যাপ', dghs_loc: 'ডিজিএইচএস' },
  },
  en: {
    name: 'About here',
    notExact: 'About here, not exact',
    notChecked: 'Not checked on the ground',
    union: 'Somewhere in this union',
    institution: 'Made-up Institution',
    how: 'Two separate machine readings',
    ask: 'Know the exact spot? Show us',
    wrong: 'Wrong institution? Tell us',
    credit: { nsdi: 'Survey of Bangladesh (NSDI)', osm: '© OpenStreetMap', dghs_loc: 'Directorate General of Health Services (DGHS)' },
    short: { nsdi: 'NSDI', osm: 'OpenStreetMap', dghs_loc: 'DGHS' },
  },
} as const;

const SHOTS = `${SCREENSHOTS}/about-here`;

/** A11: no coordinate of a marker (three decimals of it, in either script) and no list's record id in what a person reads. */
function noPosition(text: string, work: AboutWork) {
  const ascii = text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
  for (const { lon, lat } of work.rows) for (const v of [lon, lat]) expect(ascii).not.toContain(String(v).slice(0, 6));
  expect(ascii).not.toMatch(/\b(nsdi|osm|dghs_loc|deshmap_pin):/);
  expect(ascii).not.toMatch(/agent_site|loc\.about|dm-loc/);
}

/** Whether each disc's middle, the marker's point, is inside the shaded place on the small map. */
const inShade = (map: Locator) =>
  map.locator('svg:has([data-area])').evaluate((svg) => {
    const area = svg.querySelector<SVGGeometryElement>('[data-area]')!;
    return [...svg.querySelectorAll<SVGCircleElement>('[data-about-disc]')].map((c) => area.isPointInFill(new DOMPoint(c.cx.baseVal.value, c.cy.baseVal.value)));
  });

test.describe('about here, in words', () => {
  let works: AboutWork[];
  test.beforeAll(async () => {
    works = await writeAboutFixture();
  });
  test.afterAll(() => closeE2eDb());

  for (const lang of ['bn', 'en'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      test(`the work page, the preview and the story, ${lang}, ${theme}`, async ({ page }, info) => {
        const say = SAYS[lang];
        await page.emulateMedia({ colorScheme: theme });
        const shot = (name: string) => `${SHOTS}/${name}-${info.project.name}-${lang}-${theme}.png`;
        // the first work has one institution, the last has two
        for (const [work, which] of [[works[0], 'one'], [works[2], 'two']] as const) {
          await page.goto(`/w/${work.recordId}?lang=${lang}`);
          const map = page.getByTestId('minimap');
          await expect(map).toHaveAttribute('data-precision', '3');
          await expect(map.locator('[data-precision="3"]')).toContainText(say.union);
          await expect(map.getByTestId('minimap-about-line').locator('p')).toHaveText(work.rows.map((r) => `${say.name}: ${lang === 'bn' ? r.feature.name_bn : r.feature.name_en}`));
          // the shaded union stays, with a ring and a disc for each institution and no pin
          await expect(map.locator('[data-area]')).toHaveCount(1);
          await expect(map.getByTestId('minimap-about')).toHaveCount(work.rows.length);
          await expect(map.locator('[data-about-disc]')).toHaveCount(work.rows.length);
          expect(await inShade(map)).toEqual(work.rows.map(() => true));
          await expect(map.locator('[data-pin]')).toHaveCount(0);
          await expect(map.getByRole('img', { name: say.notExact })).toHaveCount(work.rows.length);
          const box = (await map.getByTestId('minimap-about').first().boundingBox())!;
          expect([Math.round(box.width), Math.round(box.height)]).toEqual([18, 18]);

          const block = page.getByTestId('about-here');
          await expect(block.getByRole('heading')).toHaveText(say.name);
          await expect(block.getByTestId('about-here-part')).toHaveCount(work.rows.length);
          await expect(block.getByTestId('about-here-part').first()).toContainText(say.institution);
          await expect(block).toContainText(say.notChecked);
          for (const row of work.rows) await expect(block.getByTestId('about-here-credit')).toContainText(say.credit[row.list as keyof typeof say.credit]);
          await expect(block.getByRole('link')).toHaveCount(3);
          await expect(block.getByRole('link', { name: say.ask })).toHaveAttribute('href', `/contribute/${encodeURIComponent(work.recordId)}?add=pin`);
          await expect(block.getByRole('link', { name: say.wrong })).toHaveAttribute('href', `/corrections?record=${encodeURIComponent(work.recordId)}`);
          await expect(page.getByTestId('place-hint')).toHaveCount(0);
          await expect(page.getByTestId('how-lines')).toContainText(say.how);
          noPosition(await page.locator('body').innerText(), work);
          await page.locator('section:has(#where-h)').screenshot({ path: shot(`work-${which}`) });

          await page.goto(`/s/${work.recordId}?lang=${lang}`);
          const line = page.getByTestId('about-place-line');
          const at = work.rows.map((r) => `${lang === 'bn' ? r.feature.name_bn : r.feature.name_en} (${say.short[r.list as keyof typeof say.short]})`);
          await expect(line.locator('p').first()).toHaveText([say.notExact, ...at, say.notChecked].join(' · '));
          await expect(page.getByTestId('place-hint-line')).toHaveCount(0);
          noPosition(await page.locator('body').innerText(), work);
          await page.screenshot({ path: shot(`story-${which}`) });

          await page.goto(`/?place=${work.unionId}&work=${encodeURIComponent(work.recordId)}&lang=${lang}`);
          const preview = page.getByTestId('work-preview').getByTestId('about-place-line');
          await expect(preview.locator('p').first()).toHaveText([say.notExact, ...at, say.notChecked].join(' · '));
          await expect(preview.getByTestId('about-here-credit')).toBeAttached();
          await preview.scrollIntoViewIfNeeded();
          await page.screenshot({ path: shot(`preview-${which}`) });
        }
      });
    }
  }

  // SPEC §5 rule 6: up to 2 km outside the union's outline, as the list gives it and never moved in.
  test('a marker just outside its union is drawn there, beside the shaded union', async ({ page }, info) => {
    const work = works[1];
    const lang = info.project.name === 'phone' ? 'bn' : 'en';
    await page.goto(`/w/${work.recordId}?lang=${lang}`);
    const map = page.getByTestId('minimap');
    await expect(map.locator('[data-area]')).toHaveCount(1);
    // on the map, not cut off at its edge
    await expect(map.getByTestId('minimap-about')).toBeVisible();
    const [frame, ring] = [(await map.boundingBox())!, (await map.getByTestId('minimap-about').boundingBox())!];
    expect(ring.x).toBeGreaterThanOrEqual(frame.x);
    expect(ring.y).toBeGreaterThanOrEqual(frame.y);
    expect(ring.x + ring.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(await inShade(map)).toEqual([false]);
    await expect(map.locator('[data-precision="3"]')).toContainText(SAYS[lang].union);
    await expect(page.getByTestId('about-here')).toContainText(SAYS[lang].notChecked);
    await page.locator('section:has(#where-h)').screenshot({ path: `${SHOTS}/work-outside-${info.project.name}-${lang}.png` });
  });
});
