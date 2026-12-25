import { gzipSync } from 'node:zlib';
import type { APIRequestContext } from '@playwright/test';
import { cleanSignup, e2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, PRODUCTION, test } from './fixtures';

// Card C15 item 42: a first-load budget for /me, signed out and for a member with the sign-up switch
// on (E2E_NET2=1), so growth is seen. Measured as e2e/map-budget.spec.ts measures `/`: every
// <script src> of the page's HTML, gzip -9, without the noModule polyfill; only on a production
// build. The two limits are the numbers measured at the gate plus about 2 KB, set by the
// orchestrator: measured on the production build on 25 December 2026 (card C17), 171.1 KB signed
// out and 171.1 KB for a member.
const ME_SIGNED_OUT_KB = 173;
const ME_MEMBER_KB = 175;

async function firstLoadKb(request: APIRequestContext, html: string): Promise<{ kb: number; files: number }> {
  const scripts = [...new Set([...html.matchAll(/<script([^>]*)src="([^"]+)"([^>]*)>/g)].filter((m) => !/nomodule/i.test(m[1] + m[3])).map((m) => m[2]))];
  let total = 0;
  for (const src of scripts) total += gzipSync(await (await request.get(src)).body(), { level: 9 }).length;
  return { kb: total / 1024, files: scripts.length };
}

test.describe('/me budget', () => {
  test.skip(!PRODUCTION, 'only a production build has its real bundles');
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');
  test.afterAll(async () => closeE2eDb());

  // The test's own context: it is inside the preview gate (e2e/fixtures.ts).
  test(`first-load JavaScript of /me signed out stays within ${ME_SIGNED_OUT_KB} KB gzipped`, async ({ context }) => {
    await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.118', 'x-forwarded-for': '198.51.100.118' });
    const html = await (await context.request.get('/me')).text();
    expect(html).toContain('data-testid="account-signed-out"');
    const { kb, files } = await firstLoadKb(context.request, html);
    console.log(`JS on /me (signed out): ${kb.toFixed(1)} KB gzip in ${files} files`);
    expect(kb).toBeLessThanOrEqual(ME_SIGNED_OUT_KB);
  });

  test(`first-load JavaScript of /me for a member stays within ${ME_MEMBER_KB} KB gzipped`, async ({ context, baseURL }) => {
    const account = await e2eAccount({});
    try {
      await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.119', 'x-forwarded-for': '198.51.100.119' });
      await context.addCookies([{ ...account.cookie, url: baseURL! }]);
      const request = context.request;
      const html = await (await request.get('/me')).text();
      // The member's page with the switch on: the ways list is there, so its code is counted.
      expect(html).toContain('data-testid="ways-panel"');
      const { kb, files } = await firstLoadKb(request, html);
      console.log(`JS on /me (member, switch on): ${kb.toFixed(1)} KB gzip in ${files} files`);
      expect(kb).toBeLessThanOrEqual(ME_MEMBER_KB);
    } finally {
      await cleanSignup({ accounts: [account.accountId], details: [{ way: account.way, detail: account.detail }] });
    }
  });
});
