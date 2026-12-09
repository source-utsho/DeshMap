import sharp from 'sharp';
import { expect, SCREENSHOTS, test } from './fixtures';

// Share cards (/api/card/[kind]/[id], docs/SPEC.md §10) and the share button's menu.

const WORK = 'C-520801';

test.describe('share card', () => {
  test('is a 1200×630 PNG for a work, a place, a firm and an office; Bangla unless asked', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    await page.goto(`/w/${WORK}`);
    const firm = (await page.getByTestId('work-page').locator('a[href^="/firm/"]').first().getAttribute('href'))!.split('/').pop()!;
    const office = (await page.getByTestId('work-page').locator('a[href^="/office/"]').first().getAttribute('href'))!.split('/').pop()!;
    const cards: [string, string][] = [
      ['work-bn', `/api/card/work/${WORK}`],
      ['work-en', `/api/card/work/${WORK}?lang=en`],
      ['work-member', `/api/card/work/P-164451`],
      ['place', '/api/card/place/gazipur-kapasia'],
      ['place-id', '/api/card/place/U-166?lang=en'],
      ['firm', `/api/card/firm/${firm}`],
      ['office', `/api/card/office/${office}`],
    ];
    const etags = new Map<string, string>();
    for (const [name, path] of cards) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()['content-type']).toBe('image/png');
      const body = await res.body();
      const meta = await sharp(body).metadata();
      expect([meta.width, meta.height], path).toEqual([1200, 630]);
      // Small enough for WhatsApp and Facebook to fetch for a preview.
      expect(body.length, path).toBeLessThan(300_000);
      etags.set(name, res.headers().etag);
      if (device === 'desktop') await sharp(body).toFile(`${SCREENSHOTS}/card-${name}.png`);
    }
    // A member's id draws the same card as the work's own; English is another card.
    expect(etags.get('work-member')).toBe(etags.get('work-bn'));
    expect(etags.get('work-en')).not.toBe(etags.get('work-bn'));
    // Revalidation is free.
    const again = await page.request.get(`/api/card/work/${WORK}`, { headers: { 'if-none-match': etags.get('work-bn')! } });
    expect(again.status()).toBe(304);
  });

  test('answers 404 for what does not exist', async ({ page }) => {
    // (A malformed percent-escape is answered 500 by Next.js itself before any route runs, on every path.)
    for (const path of ['/api/card/work/T-1', '/api/card/work/nonsense', '/api/card/admin/1', '/api/card/place/no-such-place', '/api/card/firm/1']) {
      expect((await page.request.get(path)).status(), path).toBe(404);
    }
  });
});

test.describe('share button', () => {
  test('without a share sheet, offers WhatsApp, Facebook, the link and the picture', async ({ page, context }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      // Headless Chromium on Linux has no share sheet; make sure of it.
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    });
    await page.goto(`/w/P-164451`);
    const button = page.getByTestId('share-button');
    await button.click();
    const menu = page.getByTestId('share-menu');
    await expect(menu).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    const origin = new URL(page.url()).origin;
    // The work's own address, whichever member id the page was opened with.
    const url = `${origin}/w/${WORK}`;
    const whatsapp = new URL((await menu.locator('[data-share=whatsapp]').getAttribute('href'))!);
    expect(whatsapp.origin).toBe('https://wa.me');
    expect(whatsapp.searchParams.get('text')).toContain(url);
    const facebook = new URL((await menu.locator('[data-share=facebook]').getAttribute('href'))!);
    expect(facebook.searchParams.get('u')).toBe(url);
    await expect(menu.locator('[data-share=image]')).toHaveAttribute('href', `/api/card/work/${WORK}`);
    if (testInfo.project.name === 'desktop') await page.screenshot({ path: `${SCREENSHOTS}/share-menu-desktop.png` });
    else await page.screenshot({ path: `${SCREENSHOTS}/share-menu-phone.png` });

    await menu.locator('[data-share=copy]').click();
    await expect(page.getByText('লিংক কপি হয়েছে।')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
    await expect(menu).toHaveCount(0);

    // Escape closes it and gives the focus back.
    await button.click();
    await expect(page.getByTestId('share-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('share-menu')).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test('uses the phone’s own share sheet when there is one', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: ShareData) => {
          (window as unknown as { __shared: ShareData }).__shared = data;
        },
      });
    });
    await page.goto(`/w/${WORK}?lang=en`);
    await page.getByTestId('share-button').click();
    const shared = await page.evaluate(() => (window as unknown as { __shared?: ShareData }).__shared);
    expect(shared?.url).toMatch(new RegExp(`/w/${WORK}\\?lang=en$`));
    expect(shared?.title).toBe(await page.getByRole('heading', { level: 1 }).textContent());
    await expect(page.getByTestId('share-menu')).toHaveCount(0);
  });

  test('falls back to the menu when the share sheet fails, but not when it is closed', async ({ page }) => {
    await page.addInitScript(() => {
      let calls = 0;
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async () => {
          calls += 1;
          throw new DOMException(calls === 1 ? 'closed' : 'blocked', calls === 1 ? 'AbortError' : 'NotAllowedError');
        },
      });
    });
    await page.goto(`/w/${WORK}`);
    await page.getByTestId('share-button').click();
    await expect(page.getByTestId('share-menu')).toHaveCount(0);
    await page.getByTestId('share-button').click();
    await expect(page.getByTestId('share-menu')).toBeVisible();
  });
});
