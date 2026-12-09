import type { Page } from '@playwright/test';
import { expect, mapIdle, mapReady, SCREENSHOTS, test } from './fixtures';

// Pictures of every screen of the map route, in both languages and both themes, on the phone and the
// desktop: the country, a place, a work's preview, the layers panel, the place picker, "near me".
// They land in e2e/screenshots/map-<screen>-<lang>-<theme>-<project>.png (not committed) to be looked at.

const KALIGANJ = { latitude: 24.02, longitude: 90.62 };

async function settle(page: Page) {
  await mapReady(page);
  await mapIdle(page);
  // Labels and chips fade in after their tiles arrive.
  await page.waitForTimeout(700);
}

for (const lang of ['bn', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`map screens, ${lang}, ${theme}`, async ({ page, context }, testInfo) => {
      test.setTimeout(240_000);
      const shot = (name: string) => page.screenshot({ path: `${SCREENSHOTS}/map-${name}-${lang}-${theme}-${testInfo.project.name}.png` });
      await page.emulateMedia({ colorScheme: theme });
      const q = lang === 'en' ? '&lang=en' : '';

      await page.goto(`/?lang=${lang}`);
      await settle(page);
      await shot('country');

      await page.goto(`/?place=U-166${q}`);
      await settle(page);
      await shot('place');

      await page.getByTestId('layers').click();
      await expect(page.getByTestId('filter-panel')).toBeVisible();
      await shot('filters');
      await page.getByTestId('dialog-close').click();

      await page.goto(`/?place=U-339&work=C-2696048${q}`);
      await settle(page);
      await shot('work');

      await page.goto(`/?lang=${lang}`);
      await settle(page);
      await page.getByTestId('near-me').click();
      await expect(page.getByTestId('place-picker')).toBeVisible();
      await expect(page.getByTestId('picker-list')).toBeVisible();
      await shot('picker');
      await page.getByTestId('dialog-close').click();

      await context.grantPermissions(['geolocation']);
      await context.setGeolocation(KALIGANJ);
      await page.getByTestId('near-me').click();
      await expect(page.getByTestId('near-me-card')).toBeVisible({ timeout: 45_000 });
      await settle(page);
      await shot('nearme');
    });
  }
}
