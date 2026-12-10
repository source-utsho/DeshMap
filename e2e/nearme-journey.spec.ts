import { expect, mapReady, SCREENSHOTS, test } from './fixtures';

// "Near me" (docs/SPEC.md §1): asks for the position once, finds the upazila and union in the
// browser, selects it and flies there; the coordinates never go to the server. Refused, or abroad,
// a place picker reaches every place; the last place is remembered on the device. Done means: on a
// phone, from cold load to "works in my upazila" in two taps.

// A point in Moktarpur union, Kaliganj upazila, Gazipur (checked with PostGIS: st_contains).
const KALIGANJ = { latitude: 24.02, longitude: 90.62 };

const nfc = (s: string | null) => (s ?? '').normalize('NFC');

test.describe('near me', () => {
  test('two taps to the works of my upazila; the position never leaves the device', async ({ page, context }, testInfo) => {
    test.slow();
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ ...KALIGANJ, accuracy: 25 });
    const asked: string[] = [];
    page.on('request', (request) => asked.push(request.url()));

    await page.goto('/');
    await mapReady(page);
    // Tap one: near me. (Tap two is the browser's "allow", given here by the test.)
    await page.getByTestId('near-me').click();

    await expect(page).toHaveURL(/[?&]place=U-165\b/);
    await expect.poll(async () => nfc(await page.getByTestId('place-title').textContent())).toBe(nfc('কালীগঞ্জ উপজেলা'));
    await expect(page.getByTestId('near-me-card')).toContainText('আপনার অবস্থান এই ফোনেই থাকে');
    // The works are there: the sheet is up and the feed is the upazila's.
    if (testInfo.project.name === 'phone') await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'half');
    await expect(page.locator('[data-testid=feed][data-place="U-165"] section').first()).toBeVisible();
    if (testInfo.project.name === 'phone') {
      // At the half stop the first work's headline is above the fold (review round 3: it began at
      // 735 of 740 px): the open tenders' sort rule and the value line wait for the full stop.
      await expect
        .poll(async () => (await page.getByTestId('work-card').first().boundingBox())?.y ?? 9999, { timeout: 10_000 })
        .toBeLessThan((page.viewportSize()?.height ?? 740) - 40);
      // The first work in full sight once the sheet is up (review round 1: it began below the fold).
      await page.getByTestId('sheet-handle').focus();
      await page.keyboard.press('End');
      await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'full');
      await expect.poll(async () => (await page.getByTestId('work-card').first().boundingBox())?.y ?? 9999, { timeout: 10_000 }).toBeLessThan(560);
      await page.keyboard.press('ArrowDown');
    }
    // The union it found, one tap away.
    await expect.poll(async () => nfc(await page.getByTestId('near-union').textContent())).toContain(nfc('মোক্তারপুর ইউনিয়নে'));
    // The dot is on this screen only.
    await expect(page.getByTestId('live-dot')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOTS}/nearme-${testInfo.project.name}.png` });

    // Nothing that went to the server carries the position: only place ids and the shared outline files.
    for (const url of asked) {
      expect(url, url).not.toMatch(/90\.62|24\.02|lat=|lng=|lon=/);
    }
    const geo = asked.filter((u) => u.includes('/geo/')).map((u) => new URL(u).pathname.replace(/^\/geo\/[0-9a-f]+\//, ''));
    expect(geo).toEqual(['districts.json', 'd/D-20.json']);
  });

  test('the union it found is one tap away', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(KALIGANJ);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await page.getByTestId('near-union-show').click();
    await expect(page).toHaveURL(/[?&]place=UN-3476\b/);
    await expect.poll(async () => nfc(await page.getByTestId('place-title').textContent())).toBe(nfc('মোক্তারপুর ইউনিয়ন'));
  });

  // Review round 6: the card (and the button) go when the union's sheet opens, and focus fell to
  // <body>; with the keyboard it now lands on the union's heading.
  test('with the keyboard, the union\'s heading takes the focus', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(KALIGANJ);
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await page.getByTestId('near-union-show').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/[?&]place=UN-3476\b/);
    await expect(page.getByTestId('place-title')).toBeFocused();
  });

  test('refused: the place picker reaches every upazila, and search is a tap away', async ({ page }, testInfo) => {
    test.slow();
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    const picker = page.getByRole('dialog', { name: 'এলাকা বেছে নিন' });
    await expect(picker).toBeVisible();
    await expect(picker.getByTestId('picker-notice')).toContainText('অবস্থান পাওয়া যায়নি');
    await page.screenshot({ path: `${SCREENSHOTS}/nearme-picker-${testInfo.project.name}.png` });

    await picker.locator('[data-place="DIV-3"]').click();
    await expect(page.getByRole('dialog', { name: 'ঢাকা বিভাগের জেলাগুলো' })).toBeVisible();
    await page.getByRole('dialog').locator('[data-place="D-20"]').click();
    const upazilas = page.getByRole('dialog', { name: 'গাজীপুর জেলার উপজেলাগুলো' });
    await expect(upazilas).toBeVisible();
    // Back and forth, then the upazila.
    await page.getByTestId('picker-back').click();
    await page.getByRole('dialog').locator('[data-place="D-20"]').click();
    await upazilas.locator('[data-place="U-166"]').click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(/[?&]place=U-166\b/);
    await expect.poll(async () => nfc(await page.getByTestId('place-title').textContent())).toBe(nfc('কাপাসিয়া উপজেলা'));

    // And search, from the picker.
    await page.getByTestId('near-me').click();
    await page.getByRole('dialog', { name: 'এলাকা বেছে নিন' }).getByRole('button', { name: 'নাম লিখে খুঁজুন' }).click();
    await expect(page.getByRole('dialog', { name: 'খুঁজুন' })).toBeVisible();
  });

  test('outside Bangladesh: says so, and offers the picker', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 51.5, longitude: -0.12 });
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect(page.getByRole('dialog', { name: 'এলাকা বেছে নিন' }).getByTestId('picker-notice')).toContainText('আপনি বাংলাদেশের বাইরে আছেন বলে মনে হচ্ছে');
  });

  test('the last place is remembered on this device, and closing it stays closed', async ({ page, context }) => {
    await page.goto('/?place=U-166');
    await expect.poll(async () => nfc(await page.getByTestId('place-title').textContent())).toBe(nfc('কাপাসিয়া উপজেলা'));
    expect(await page.evaluate(() => localStorage.getItem('deshmap.lastPlace'))).toContain('"placeId":"U-166"');
    expect(await page.evaluate(() => localStorage.getItem('deshmap.lastPlace'))).not.toMatch(/lat|lng|lon/);

    // A new visit (a new tab) to the bare address opens the place again.
    const again = await context.newPage();
    await again.goto('/');
    await expect(again).toHaveURL(/[?&]place=U-166\b/);
    await expect.poll(async () => nfc(await again.getByTestId('place-title').textContent())).toBe(nfc('কাপাসিয়া উপজেলা'));
    // Closed, it stays closed for the rest of the visit.
    await again.getByTestId('place-close').click();
    await expect(again).toHaveURL(/\/$/);
    await again.reload();
    await expect(again.getByRole('heading', { level: 1 })).toHaveText('আপনার এলাকার কাজ দেখুন');
    await again.close();
  });
});

test.describe('near me in English', () => {
  test('names the place and the union in English', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(KALIGANJ);
    await page.goto('/?lang=en');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect(page.getByTestId('place-title')).toHaveText('Kaliganj Upazila');
    await expect(page.getByTestId('near-me-card')).toContainText('Your location stays on this device');
    // Taken by the live map's crossing rules with the accuracy circle inside: the boundary notice's "now" words.
    await expect(page.getByTestId('near-union')).toContainText('You’re in Moktarpur Union.');
  });
});
