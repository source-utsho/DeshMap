import { expect, fullPageScreenshot, SCREENSHOTS, test } from './fixtures';

// Round 2, R1: records from the other warehouse sources (docs/DATA.md "Other sources (round 2,
// R1)"), on the live `pub`. Ids are the sources' own and stable: C-2713199 is an e-GP contract whose
// BPPA award report (B-15883) the warehouse matched; WC-1885548 a World Bank-financed seed godown,
// in US dollars, with no e-GP record. (WC-1889718, the river-bank protection at Hatiya this test
// used first, is e-GP contract C-15015 - same package, same day - and joins it since the
// independent check of R1.)

test.describe('other sources (R1)', () => {
  test('a BPPA report joins its e-GP work, named as the source, and its own id leads there', async ({ page }) => {
    await page.goto('/w/C-2713199?lang=en');
    const report = page.locator('[data-record="B-15883"]');
    await expect(report).toHaveAttribute('data-kind', 'bppa_award');
    await expect(report).toContainText('Contract award report (BPPA)');
    await page.goto('/w/B-15883?lang=en');
    await expect(page.locator('[data-record="C-2713199"]')).toBeVisible();
    await expect(page.locator('[data-record="B-15883"]')).toContainText('You came here from this record');
  });

  test('a World Bank contract with no e-GP record: its dollars as printed, its firm, its source', async ({ page }, testInfo) => {
    await page.goto('/w/WC-1885548?lang=en');
    await expect(page.locator('h1')).toBeVisible();
    // the header says the dollars, not "amount not published"
    await expect(page.getByTestId('value-usd')).toContainText('US$ 2,85,125.45');
    await expect(page.locator('[data-field=contractValueUsd]')).toContainText('US$ 2,85,125.45');
    await expect(page.locator('[data-record="WC-1885548"]')).toContainText('World Bank-financed contract');
    await expect(page.locator('[data-field=firm]')).toBeVisible();
    // not drawn: none of these sources gives a site
    await expect(page.getByTestId('minimap')).not.toHaveAttribute('data-precision', /^[12]$/);
    await fullPageScreenshot(page, `${SCREENSHOTS}/r1-world-bank-contract-en-${testInfo.project.name}.png`);

    await page.goto('/w/WC-1885548?lang=bn');
    await expect(page.locator('[data-field=contractValueUsd]')).toContainText('২,৮৫,১২৫.৪৫ মার্কিন ডলার');
    await expect(page.locator('[data-record="WC-1885548"]')).toContainText('বিশ্বব্যাংকের অর্থায়নে চুক্তি');
  });

  // Independent check of R1 (11 Dec 2026), after the fixes
  test('one work, never two: a World Bank contract that is an e-GP contract, an approval of an existing project', async ({ page }) => {
    // WC-1621390 and C-645910: JAM/AF-50, signed 7 Jan 2020, US$ 2,631,902 / Tk 223,172,103
    await page.goto('/w/WC-1621390?lang=en');
    await expect(page.locator('[data-record="C-645910"]')).toBeVisible();
    await expect(page.locator('[data-record="WC-1621390"]')).toBeVisible();
    await page.goto('/w/WC-1889718?lang=en');
    await expect(page.locator('[data-record="C-15015"]')).toBeVisible();
    // the Dhaka-Ashulia elevated expressway's ECNEC approval joins its ADP project
    await page.goto('/w/E-6a93f79f1c79f3cb24e0ad0c?lang=en');
    await expect(page.locator('[data-record="G-f8fe1a0a-7673-47a7-8d70-4897e6ec913c"]')).toBeVisible();
  });

  test('no letter, email, mobile number or person\'s name as a title', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the API is the same on every device');
    for (const id of ['BN-1645', 'BN-2474', 'BN-2756', 'WC-1531849', 'WC-1675520', 'BN-1560']) {
      const response = await page.request.get(`/api/v1/works/${id}`);
      expect(response.status(), id).toBe(200);
      const text = await response.text();
      expect(text, id).not.toMatch(/@gmail|\+880|This is to notify|House# 8\/2|Abc Example|Def Example|Ghi Example/);
    }
    await page.goto('/w/BN-2756?lang=en');
    await expect(page.locator('main')).not.toContainText('Shamoly');
    await expect(page.locator('main')).not.toContainText('Amount not published');
    await expect(page.getByTestId('value-in-letter')).toBeVisible();
    await fullPageScreenshot(page, `${SCREENSHOTS}/r1-check-bppa-notice-en-${testInfo.project.name}.png`);
  });

  test('an award printed in US dollars says its dollars, not "amount not published"', async ({ page }) => {
    await page.goto('/w/B-13295?lang=en');
    await expect(page.getByTestId('value-usd')).toContainText('US$ 11,00,000');
    await page.goto('/w/MN-aiib-d1b88ec8b7d8108b6867865b?lang=en');
    await expect(page.getByTestId('value-usd')).toContainText('US$');
  });

  test('a relief office\'s staff matters are not works; its notices link to the office\'s portal and are dated as orders', async ({ page }, testInfo) => {
    for (const id of ['DL-388', 'DL-632']) {
      const response = await page.request.get(`/w/${id}?lang=en`);
      expect(response.status(), id).toBe(404);
    }
    await page.goto('/w/DL-4?lang=en');
    await expect(page.locator('[data-record="DL-4"] a[href^="https://drro.patuakhali.gov.bd/pages/notices/"]').first()).toBeVisible();
    await expect(page.locator('main')).not.toContainText('Tender was expected');
    await expect(page.locator('main')).not.toContainText('the council’s website');
    await page.goto('/w/DL-4');
    await fullPageScreenshot(page, `${SCREENSHOTS}/r1-check-relief-notice-bn-${testInfo.project.name}.png`);
  });

  test('the API names each record\'s source; a search for an id as written goes to its work', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the API is the same on every device');
    const response = await page.request.get('/api/v1/works/WC-1885548');
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { records: { recordId: string; kind: string; source: string }[] };
    expect(body.records.find((r) => r.recordId === 'WC-1885548')).toMatchObject({ kind: 'wb_contract', source: 'World Bank-financed contract' });
    const other = await page.request.get('/api/v1/works/B-15883');
    const joined = (await other.json()) as { records: { recordId: string; source: string }[] };
    expect(joined.records.map((r) => r.recordId)).toContain('C-2713199');
    expect(joined.records.find((r) => r.recordId === 'B-15883')?.source).toBe('Contract award report (BPPA)');
  });
});
