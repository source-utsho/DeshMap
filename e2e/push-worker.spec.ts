import { expect, test } from './fixtures';

// docs/SPEC.md §9: the service worker (public/sw.js "push") shows the alert DeshMap's worker sent,
// remembering where a tap goes. Run in the full Chromium: the headless shell refuses every
// notification, whatever permission is granted.
test.use({ channel: 'chromium' });

test('the service worker shows the alert it is sent, with where a tap goes', async ({ page }) => {
  test.skip(test.info().project.name === 'phone', 'the worker is the same on both: once is enough');
  await page.context().grantPermissions(['notifications']);
  await page.goto('/following');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 30_000 }).toBe(true);
  // Delivered the way a push service delivers it (DevTools: ServiceWorker.deliverPushMessage).
  const cdp = await page.context().newCDPSession(page);
  const registrations: { registrationId: string; scopeURL: string }[] = [];
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e: { registrations: { registrationId: string; scopeURL: string }[] }) => registrations.push(...e.registrations));
  await cdp.send('ServiceWorker.enable');
  await expect.poll(() => registrations.length).toBeGreaterThan(0);
  const origin = new URL(page.url()).origin;
  const sent = {
    title: 'কাপাসিয়া উপজেলায় ২টি নতুন টেন্ডার',
    body: 'সড়কের কাজ · বন্ধ হবে ১২ জানুয়ারি ২০২৭',
    url: '/place/gazipur-kapasia?stage=tender_open',
    tag: 'place:U-166',
    lang: 'bn',
  };
  await cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId: registrations[0].registrationId, data: JSON.stringify(sent) });
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        return (await reg.getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, lang: n.lang, data: n.data }));
      }),
    )
    .toEqual([{ title: sent.title, body: sent.body, tag: sent.tag, lang: 'bn', data: { url: sent.url } }]);

  // A message pointing elsewhere opens DeshMap's own page instead.
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin,
    registrationId: registrations[0].registrationId,
    data: JSON.stringify({ ...sent, tag: 'other', url: 'https://elsewhere.example/x' }),
  });
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        return (await reg.getNotifications({ tag: 'other' })).map((n) => n.data);
      }),
    )
    .toEqual([{ url: '/following' }]);
});
