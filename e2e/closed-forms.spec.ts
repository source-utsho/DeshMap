import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { cleanUp, closeE2eDb, e2eDb, identityOf, seedBefore, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { fill } from '../src/lib/i18n/core';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { refuseLive } from '../src/lib/posts/testing';
import { expect, test } from './fixtures';

// The photo flow and the answer to an open report, left open while people's posts are switched on
// (docs/specs/network-3-posts, C66): the server takes nothing new, and the form says so. With posts off, as only
// then these two are drawn; the refusal is the one that e2e/net3-old-forms.spec.ts gets from the server.

test.use({ serviceWorkers: 'block' });
test.skip(({ isMobile }) => !isMobile, 'phone only (360×740)');

const identities: (string | null)[] = [];
test.beforeAll(() => refuseLive(e2eDb()));
test.beforeEach(({ context }) => context.setExtraHTTPHeaders({ 'x-real-ip': testIp() }));
test.afterEach(async ({ context }) => void identities.push(await identityOf(context).catch(() => null)));
test.afterAll(async () => {
  await cleanUp({ identities });
  await closeE2eDb();
});

const refuse = (page: Page) =>
  page.route(/\/api\/(media|contrib)$/, (route) => route.fulfill({ status: 403, contentType: 'application/problem+json', body: JSON.stringify({ type: 'closed', title: 'closed', status: 403 }) }));

test('the photo flow: not sent, and where it goes now', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the browser writes down the 403
  await page.goto('/capture?work=C-410849');
  await refuse(page);
  await page.getByTestId('capture-input').setInputFiles({ name: 'e2e.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1200, 900) });
  await page.getByTestId('capture-send').click();
  await expect(page.getByTestId('capture-error')).toHaveText(fill(contribBn['error.closed'], 'bn'));
  await expect(page.getByTestId('capture-sent')).toHaveCount(0);
});

test('the answer to an open report: not sent, and what was chosen is still there', async ({ page, allowProblems }) => {
  allowProblems.value = true;
  const report = await seedBefore({ kind: 'open', status: 'approved', placeId: 'UN-3369', picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() });
  identities.push(report.identityId);
  await page.goto(`/open-report/${report.id}?lang=en`);
  await refuse(page);
  await page.getByTestId('answer-open').click();
  await page.getByTestId('answer-choice').first().click();
  await page.getByTestId('answer-send').click();
  await expect(page.getByTestId('answer-error')).toHaveText(fill(contribEn['error.closed'], 'en'));
  await expect(page.getByTestId('answer-chosen')).toBeVisible();
});
