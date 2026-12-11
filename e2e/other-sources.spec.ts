import { expect, fullPageScreenshot, SCREENSHOTS, test } from './fixtures';

// Round 2, R1: records from the other warehouse sources (docs/DATA.md "Other sources (round 2,
// R1)"), on the live `pub`. Ids are the sources' own and stable: C-2713199 is an e-GP contract whose
// BPPA award report (B-15883) the warehouse matched; WC-1880828 a World Bank-financed mini piped
// water supply scheme, in US dollars, with no e-GP record. (WC-1889718, the river-bank protection
// at Hatiya this test used first, is e-GP contract C-15015 - same package, same day - and joins it
// since the independent check of R1; WC-1885548, the seed godown used next, is C-14278 - same day,
// value and title - and joins it since the second check.)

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

  // Second independent check of R1 (11 Dec 2026), after the fixes
  test('one work, never two: awards the same day, value and words as an e-GP contract join it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the API is the same on every device');
    // [outside award, the e-GP contract it is]: WC-1618526 is BMWSSP/W-13 (the e-GP package
    // "BMWSSP/WD-13"), B-15087 shares C-118104's package number, B-11611 and WC-1622302 are both
    // C-597976 (Kamalganj and Baralekha piped water supply, 23 June 2020)
    for (const [id, contract] of [['WC-1618526', 'C-596316'], ['B-15087', 'C-118104'], ['B-11611', 'C-597976'], ['WC-1622302', 'C-597976'], ['WC-1885548', 'C-14278']]) {
      const response = await page.request.get(`/api/v1/works/${id}`);
      expect(response.status(), id).toBe(200);
      const body = (await response.json()) as { records: { recordId: string }[] };
      expect(body.records.map((r) => r.recordId), id).toContain(contract);
    }
  });

  test('no official or person as winner, office or title; tender notices are not orders; no HTML references', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the API is the same on every device');
    for (const id of ['BN-2064', 'BN-4264', 'B-13883', 'WC-1553401', 'WC-1518000', 'WC-1277565']) {
      const response = await page.request.get(`/api/v1/works/${id}`);
      expect(response.status(), id).toBe(200);
      const text = await response.text();
      expect(text, id).not.toMatch(/Jahed Hossain|Omar Faruque|tawrit|Aziz Halim|ZULAYMINAYN/);
      // (an office named by its post - "Executive Engineer, RHD, Road Division, Naogaon" - is an
      // office; as a BPPA notice's winner it is not a firm)
      const body = JSON.parse(text) as { records: { recordId: string; officeName: string | null; detail: Record<string, unknown> }[] };
      const own = body.records.find((r) => r.recordId === id);
      expect(own?.detail.winner, id).toBeUndefined();
      if (id === 'B-13883') expect(own?.officeName ?? null).toBeNull();
    }
    for (const id of ['DL-563', 'DL-580', 'DL-581']) {
      const response = await page.request.get(`/w/${id}?lang=en`);
      expect(response.status(), id).toBe(404);
    }
    const relief = await page.request.get('/api/v1/works/R-733');
    const text = await relief.text();
    expect(text).not.toContain('&#39;');
    expect(text).toContain("'ফণী'");
  });

  test('an ECNEC approval\'s cost is the approved cost, not an allocation', async ({ page }, testInfo) => {
    await page.goto('/w/E-6940360035ce18e1c05803dd?lang=en');
    const plan = page.locator('[data-step="plan"]');
    await expect(plan).toContainText('Approved cost');
    await expect(plan).not.toContainText('Allocation');
    await page.goto('/w/E-6940360035ce18e1c05803dd?lang=bn');
    await expect(page.locator('[data-step="plan"]')).toContainText('অনুমোদিত খরচ');
    await fullPageScreenshot(page, `${SCREENSHOTS}/r1-check2-ecnec-bn-${testInfo.project.name}.png`);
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

  // Third independent check of R1 (11 Dec 2026)
  test('one work, never two between the R1 sources; an award equal to an e-GP contract to the paisa joins it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the API is the same on every device');
    // [record, a record of the same award]: a BPPA report and the World Bank notice (BEZA WD-1211)
    // or contract (CPTU/S-15, same day, 83.8 Tk/US$); a road notice the Bank published three times;
    // an AIIB contract co-financed with the World Bank (BMWSSP W-53B); a World Bank notice and a BPPA
    // report equal to an e-GP contract to the paisa, with the same winner
    for (const [id, same] of [['B-10043', 'WN-OP00063490'], ['B-10000', 'WC-1570146'], ['WN-OP00414990', 'WN-OP00417180'],
                              ['MC-4080a1bbe0cc8933d2fb53a5-1', 'C-241964'], ['WN-OP00146081', 'C-725233'], ['B-9559', 'C-794240']]) {
      const response = await page.request.get(`/api/v1/works/${id}`);
      expect(response.status(), id).toBe(200);
      const body = (await response.json()) as { records: { recordId: string }[] };
      expect(body.records.map((r) => r.recordId), id).toContain(same);
    }
  });

  test('no individual consultant named in a title, package number or OCDS release; no person as office; no placeholder title or empty winner', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the API is the same on every device');
    type Rec = { recordId: string; titleEn: string | null; description: string | null; packageNo: string | null; officeName: string | null; detail: Record<string, unknown> };
    const own = async (id: string) => {
      const response = await page.request.get(`/api/v1/works/${id}`);
      expect(response.status(), id).toBe(200);
      return ((await response.json()) as { records: Rec[] }).records.find((r) => r.recordId === id)!;
    };
    // "PMU-S-286: <name>", "S-268: <name>", "INT'L:<name>--…", "Sr. <name>": no title, and the
    // package number only as its code
    for (const id of ['WC-1277805', 'WC-1269602', 'WC-1228813', 'WC-1570146']) {
      const r = await own(id);
      expect(r.titleEn, id).toBeNull();
      expect(r.description, id).toBeNull();
      expect(r.packageNo ?? '', id).not.toMatch(/\s/);
      const ocds = await page.request.get(`/api/v1/ocds/releases/${id}`);
      if (ocds.ok()) expect(await ocds.text(), id).not.toMatch(/S-\d+\s*:\s*[A-Z]{2,}|INT'L:[A-Z]/);
    }
    expect((await own('WC-1277805')).packageNo).toBe('PMU-S-286');
    // a BPPA report whose office is an official's name, no honorific
    expect((await own('B-9667')).officeName).toBeNull();
    // "He has been selected as first rank", "Contract signed": no title
    for (const id of ['WC-1560844', 'WC-1676473']) expect((await own(id)).titleEn, id).toBeNull();
    // a World Bank notice that withheld its individual winners has no empty winners
    const winners = (await own('WN-OP00114495')).detail.winners as unknown[] | undefined;
    for (const w of winners ?? []) expect(Object.keys(w as object).length).toBeGreaterThan(0);
  });
});
