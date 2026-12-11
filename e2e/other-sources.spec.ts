import { expect, fullPageScreenshot, SCREENSHOTS, test } from './fixtures';

// Round 2, R1: records from the other warehouse sources (docs/DATA.md "Other sources (round 2,
// R1)"), on the live `pub`. Ids are the sources' own and stable: C-2713199 is an e-GP contract whose
// BPPA award report (B-15883) the warehouse matched; WC-1880828 a World Bank-financed mini piped
// water supply scheme, in US dollars, with no e-GP record. (WC-1889718, the river-bank protection
// at Hatiya this test used first, is e-GP contract C-15015 - same package, same day - and joins it
// once the R1 fixes build pub; the stage 1 integration took this id from branch r1-fixes so the
// test holds on either build.)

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
    await page.goto('/w/WC-1880828?lang=en');
    await expect(page.locator('h1')).toBeVisible();
    // the header says the dollars, not "amount not published"
    await expect(page.getByTestId('value-usd')).toContainText('US$ 25,48,503.35');
    await expect(page.locator('[data-field=contractValueUsd]')).toContainText('US$ 25,48,503.35');
    await expect(page.locator('[data-record="WC-1880828"]')).toContainText('World Bank-financed contract');
    await expect(page.locator('[data-field=firm]')).toBeVisible();
    // not drawn: none of these sources gives a site
    await expect(page.getByTestId('minimap')).not.toHaveAttribute('data-precision', /^[12]$/);
    await fullPageScreenshot(page, `${SCREENSHOTS}/r1-world-bank-contract-en-${testInfo.project.name}.png`);

    await page.goto('/w/WC-1880828?lang=bn');
    await expect(page.locator('[data-field=contractValueUsd]')).toContainText('২৫,৪৮,৫০৩.৩৫ মার্কিন ডলার');
    await expect(page.locator('[data-record="WC-1880828"]')).toContainText('বিশ্বব্যাংকের অর্থায়নে চুক্তি');
  });

  test('the API names each record\'s source; a search for an id as written goes to its work', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the API is the same on every device');
    const response = await page.request.get('/api/v1/works/WC-1880828');
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { records: { recordId: string; kind: string; source: string }[] };
    expect(body.records.find((r) => r.recordId === 'WC-1880828')).toMatchObject({ kind: 'wb_contract', source: 'World Bank-financed contract' });
    const other = await page.request.get('/api/v1/works/B-15883');
    const joined = (await other.json()) as { records: { recordId: string; source: string }[] };
    expect(joined.records.map((r) => r.recordId)).toContain('C-2713199');
    expect(joined.records.find((r) => r.recordId === 'B-15883')?.source).toBe('Contract award report (BPPA)');
  });
});
