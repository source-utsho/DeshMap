import { expect, OWN_PAGE, test } from './fixtures';

// Network step 2 (sign-up) with its switch (DESHMAP_NET_SIGNUP) off: the site behaves exactly as
// before the step (docs/specs/network-2-sign-up, B26). Every new address answers "not found" and no
// Join button is shown. Every card of the step keeps this file green; the tests of the switched-on
// step are e2e/net2-*.spec.ts, run with E2E_NET2=1 (playwright.config.ts).

const PLACE = 'U-166'; // Kapasia upazila

// docs/specs/network-2-sign-up/PLAN.md §4, every new address with the method it answers.
const ADDRESSES: { method: 'GET' | 'POST' | 'DELETE'; path: string; data?: object }[] = [
  { method: 'GET', path: '/api/auth/ways' },
  { method: 'POST', path: '/api/auth/code/send', data: { way: 'email', to: 'e2e-off@example.com' } },
  { method: 'POST', path: '/api/auth/code/check', data: { way: 'email', to: 'e2e-off@example.com', code: '000000' } },
  { method: 'POST', path: '/api/auth/join/finish', data: { name: 'e2e off' } },
  { method: 'POST', path: '/api/auth/area', data: { placeId: PLACE } },
  { method: 'POST', path: '/api/auth/position', data: {} },
  { method: 'DELETE', path: '/api/auth/position' },
  { method: 'POST', path: '/api/auth/here', data: { on: true } },
  { method: 'POST', path: '/api/auth/facebook/start', data: {} },
  { method: 'GET', path: '/auth/facebook/callback?code=e2e&state=e2e' },
  { method: 'POST', path: '/api/auth/way/add', data: { way: 'email', to: 'e2e-off@example.com', code: '000000' } },
  { method: 'DELETE', path: '/api/auth/way/1' },
  { method: 'POST', path: '/api/auth/account/delete', data: {} },
];

test.describe('network step 2, switched off', () => {
  test('the new addresses do not exist', async ({ page, baseURL }) => {
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    for (const { method, path, data } of ADDRESSES) {
      const response = await page.request.fetch(path, { method, headers, data, maxRedirects: 0 });
      expect(response.status(), `${method} ${path}`).toBe(404);
    }
  });

  for (const path of ['/me', '/following', `/?place=${PLACE}`, `/?place=${PLACE}&pane=stories`]) {
    test(`${path} has no Join button`, async ({ page }) => {
      const html = await (await page.request.get(path)).text();
      expect(html).not.toContain('join-button');
      expect(html).not.toContain('#join=');
      await page.goto(path);
      await page.waitForLoadState('load');
      await expect(page.locator('h1, [data-testid="pane-rail"], main').first()).toBeVisible();
      await expect(page.getByTestId('join-button')).toHaveCount(0);
    });
  }

  test('the account page still offers a passkey account', async ({ page }) => {
    await page.goto('/me');
    await expect(page.getByTestId('join-sheet')).toHaveCount(0);
    // Today's form (src/components/contrib/AccountPanel.tsx): sign in, or a name and a passkey.
    const signedOut = page.getByTestId('account-signed-out');
    await expect(signedOut).toBeVisible();
    await expect(signedOut.getByTestId('signin').or(signedOut.getByTestId('no-webauthn')).first()).toBeVisible();
  });
});
