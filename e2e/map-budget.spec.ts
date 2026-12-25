import { gzipSync } from 'node:zlib';
import { cleanSignup, e2eAccount } from '../src/lib/auth/testing/e2e';
import { expect, PRODUCTION, test } from './fixtures';

// docs/DESIGN.md "Performance budget": first load on the map route ≤ 170 KB of JS (gzip) before the
// map library, which loads after first paint. Measured like the shell and foundation sessions did:
// every <script src> of the page's HTML, gzip -9, without the noModule polyfill.
//
// It is kept with every set of the network's switches (docs/specs/network-3-posts, C71): with none on in
// the normal suite, with sign-up on (E2E_NET2=1) and with posts on too (E2E_NET3=1), and in these two
// for a member as well. One build serves all three runs: E2E_BUILT=1 (playwright.config.ts).

const POSTS = process.env.E2E_NET3 === '1' || process.env.E2E_POSTS === 'on';
const SIGNUP = process.env.E2E_NET3 === '1' || process.env.E2E_NET2 === '1';
const SWITCHES = SIGNUP ? `sign-up on, posts ${POSTS ? 'on' : 'off'}` : 'no switch on';

test.describe('map route budget', () => {
  test.skip(!PRODUCTION, 'only a production build has its real bundles');
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');

  for (const reader of ['visitor', 'member'] as const) {
    test(`first-load JavaScript of / stays within 170 KB gzipped, for a ${reader}`, async ({ page, baseURL }) => {
      test.skip(reader === 'member' && !SIGNUP, 'there are members only with sign-up on');
      const member = reader === 'member' ? await e2eAccount() : null;
      try {
        if (member) await page.context().addCookies([{ ...member.cookie, url: baseURL! }]);
        const html = await (await page.request.get('/')).text();
        // The page as this reader gets it: it offers to join to a visitor alone.
        if (SIGNUP) expect(/\\?"join\\?":(true|false)/.exec(html)?.[1]).toBe(String(!member));
        const scripts = [...new Set([...html.matchAll(/<script([^>]*)src="([^"]+)"([^>]*)>/g)].filter((m) => !/nomodule/i.test(m[1] + m[3])).map((m) => m[2]))];
        let total = 0;
        let mapLibrary = false;
        for (const src of scripts) {
          const body = await (await page.request.get(src)).body();
          total += gzipSync(body, { level: 9 }).length;
          // MapLibre's own code (its WebGL painter) is not among them: it comes after first paint.
          if (body.includes('setMissingStyleImageResolver')) mapLibrary = true;
        }
        console.log(`JS on / (${SWITCHES}, ${reader}): ${(total / 1024).toFixed(2)} KB gzip in ${scripts.length} files`);
        expect(total / 1024).toBeLessThanOrEqual(170);
        expect(mapLibrary).toBe(false);
      } finally {
        if (member) await cleanSignup({ accounts: [member.accountId], details: [member] });
      }
    });
  }
});
