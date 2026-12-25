import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { LIMITS } from '../src/lib/contrib/limits';
import { cleanUp, e2eDb, identityOf, sameOrigin, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { ipKey } from '../src/lib/http';
import { rateLimit, windowStart, type RateLimitRule } from '../src/lib/http/rate-limit';
import { newIdentityId } from '../src/lib/identity/token';
import { cleanPosts, seedComment, seedNotice, seedPost } from '../src/lib/posts/testing';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 3, check C72: every address that writes takes a request from DeshMap's own pages
// only, from a member who is not blocked where it is a member's, and answers 429 over each of its
// limits. Run with E2E_NET3=1 (playwright.config.ts).
//
// One list. A card adds its addresses under its own marker, and the loop at the foot asks each of
// them the same questions. What an address does with a good request is tested in the card's own
// tests, and the console's addresses in theirs.

type Rule = Omit<RateLimitRule, 'key'>;

interface Write {
  /** A GET is here for its limit: it answers DeshMap's own pages only, as a write does. */
  method: 'GET' | 'POST' | 'DELETE';
  /** As docs/specs/network-3-posts/PLAN.md §4 writes it: the test's name. */
  address: string;
  /** Who may: a signed-in member who is not blocked, or anybody. */
  who: 'member' | 'anybody';
  /** With `member`: also one who is blocked. Taking back what is one's own is never refused (C7). */
  blockedToo?: true;
  /** Its limits in app.rate_limit, by what they count: the network address, the account id, the device's identity. */
  limits: { address: Rule; member?: Rule; device?: Rule };
  /**
   * A request that is answered 2xx when `member` sends it. Called anew for every question, because a
   * delete works once. `after` takes what removes the rows made here, but for what cleanPosts() finds
   * by the member's account: that is done.
   */
  make(at: { member: E2eAccount; after: (clean: () => Promise<unknown>) => void }): Promise<{ path: string; data?: object | Buffer; headers?: Record<string, string> }>;
}

/** The id of a member's photo in a post of its own, with a picture to serve. */
const photoOf = async ({ accountId }: E2eAccount) => (await seedPost({ accountId, photos: [{ picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() }] })).photos[0]!.photoId;

const WRITES: Write[] = [
  // The example, from step 2: a member chooses their area.
  {
    method: 'POST',
    address: '/api/auth/area',
    who: 'member',
    limits: { address: LIMITS.authIp },
    make: async () => ({ path: '/api/auth/area', data: { placeId: 'U-166' } }),
  },

  // — card 2: posting: words, delete, limits —
  {
    method: 'POST',
    address: '/api/posts',
    who: 'member',
    // One member's limit is the owner's setting (DESHMAP_POSTS_PER_HOUR): more than any setting would allow.
    limits: { address: LIMITS.postsIp, member: { bucket: 'posts:acct', limit: 1_000, windowSec: 3600 } },
    // Khansama: its page is in no other test.
    make: async () => ({ path: '/api/posts', data: { key: newIdentityId(), page: { kind: 'place', id: 'U-402' }, body: 'e2e net3-requests <b>x</b>' } }),
  },
  {
    method: 'DELETE',
    address: '/api/posts/[postId]',
    who: 'member',
    blockedToo: true,
    limits: { address: LIMITS.postsIp, member: LIMITS.postsDeleteAccount },
    make: async ({ member }) => ({ path: `/api/posts/${(await seedPost({ accountId: member.accountId })).postId}` }),
  },

  // — card 3: the strip and the page facts —

  // — card 4: reading posts —
  {
    method: 'GET',
    address: '/api/posts/page',
    who: 'anybody',
    limits: { address: LIMITS.postsReadIp },
    make: async () => ({ path: '/api/posts/page?kind=place&id=U-166' }),
  },

  // — card 5: the post card and the pages —

  // — card 6: join before acting —

  // — card 7: the post sheet —

  // — card 8: photos on the server —
  {
    method: 'POST',
    address: '/api/posts/photo',
    who: 'member',
    limits: { address: LIMITS.postPhotoIp, member: LIMITS.postPhotoAccount },
    make: async () => ({ path: '/api/posts/photo', data: await makeJpeg(480, 360), headers: { 'content-type': 'image/jpeg' } }),
  },
  {
    method: 'GET',
    address: '/api/posts/photo/[photoId]',
    who: 'anybody',
    limits: { address: LIMITS.postPhotoReadIp },
    make: async ({ member }) => ({ path: `/api/posts/photo/${await photoOf(member)}?size=thumb` }),
  },
  {
    method: 'POST',
    address: '/api/posts/photo/[photoId]/blur',
    who: 'member',
    limits: { address: LIMITS.postPhotoBlurIp, member: LIMITS.postPhotoBlurAccount },
    make: async ({ member }) => ({ path: `/api/posts/photo/${await photoOf(member)}/blur`, data: { spots: [{ x: 0.2, y: 0.2, w: 0.3, h: 0.3 }] } }),
  },

  // — card 9: the post camera and the member’s own blur —

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —
  // Step 1's two addresses with their limits (e2e/net1-api.spec.ts); they answer posts too now.
  {
    method: 'GET',
    address: '/api/now',
    who: 'anybody',
    limits: { address: { bucket: 'feed:ip', limit: 200, windowSec: 600 } },
    make: async () => ({ path: '/api/now?place=U-166&posts=1' }),
  },
  {
    method: 'POST',
    address: '/api/now/following',
    who: 'anybody',
    limits: { address: { bucket: 'now:following:ip', limit: 120, windowSec: 600 } },
    make: async () => ({ path: '/api/now/following', data: { items: [{ kind: 'place', id: 'U-166' }], posts: true } }),
  },

  // — card 13: posts in the feed, the screen —

  // — card 14: comments and likes —
  {
    method: 'GET',
    address: '/api/posts/[postId]/comments',
    who: 'anybody',
    limits: { address: LIMITS.postsReadIp },
    make: async ({ member }) => ({ path: `/api/posts/${(await seedPost({ accountId: member.accountId })).postId}/comments` }),
  },
  {
    method: 'POST',
    address: '/api/posts/[postId]/comments',
    who: 'member',
    // One member's limit is the owner's setting (DESHMAP_COMMENTS_PER_DAY): more than any setting would allow.
    limits: { address: LIMITS.commentsIp, member: { bucket: 'comments:acct:day', limit: 1_000, windowSec: 86_400 } },
    make: async ({ member }) => ({
      path: `/api/posts/${(await seedPost({ accountId: member.accountId })).postId}/comments`,
      data: { key: newIdentityId(), body: 'e2e net3-requests <b>x</b>' },
    }),
  },
  {
    method: 'DELETE',
    address: '/api/comments/[commentId]',
    who: 'member',
    blockedToo: true,
    limits: { address: LIMITS.commentsIp, member: LIMITS.commentsDeleteAccount },
    make: async ({ member: { accountId } }) => ({ path: `/api/comments/${await seedComment({ postId: (await seedPost({ accountId })).postId, accountId })}` }),
  },
  {
    method: 'POST',
    address: '/api/posts/[postId]/like',
    who: 'member',
    limits: { address: LIMITS.likesIp, member: LIMITS.likesAccount },
    make: async ({ member }) => ({ path: `/api/posts/${(await seedPost({ accountId: member.accountId })).postId}/like`, data: { on: true } }),
  },

  // — card 15: My page and the way to it —
  {
    method: 'GET',
    address: '/api/posts/mine',
    who: 'member',
    blockedToo: true,
    limits: { address: LIMITS.postsReadIp },
    make: async () => ({ path: '/api/posts/mine' }),
  },
  {
    method: 'POST',
    address: '/api/posts/notices',
    who: 'member',
    blockedToo: true,
    limits: { address: LIMITS.noticesIp, member: LIMITS.noticesAccount },
    make: async ({ member }) => ({ path: '/api/posts/notices', data: { seen: [await seedNotice({ accountId: member.accountId, kind: 'hidden', postId: newIdentityId() })] } }),
  },

  // — card 16: latest posts on the map’s sheets —

  // — card 17: part 2 data, reports —

  // — card 18: reporting on screen, hidden lines —

  // — card 19: removal requests on the server —

  // — card 20: the removal form and the private link —

  // — card 21: blur requests —

  // — card 22: each moderator signs in as themselves —

  // — card 23: one queue on a phone —

  // — card 24: the item and the spot —

  // — card 25: the moderator’s acts on the server —

  // — card 26: the acts on screen —

  // — card 27: told and heard once —

  // — card 28: alerts at once —

  // — card 29: the hold —

  // — card 30: the rules for posts —

  // — card 31: Terms and Privacy —

  // — card 32: leaving, the member’s choice —

  // — card 33: docs —
];

/** What a request brings that comes from no page of DeshMap's: a script, another site, a site beside it. */
const ELSEWHERE: Record<string, string>[] = [
  {},
  { origin: 'https://elsewhere.example.com' },
  { 'sec-fetch-site': 'cross-site' },
  { 'sec-fetch-site': 'same-site', origin: 'https://elsewhere.example.com' },
];

/** Uses up a limit, so that the next request is one too many. */
async function useUp(rule: Rule, key: string): Promise<void> {
  const left = windowStart(new Date(), rule.windowSec).getTime() + rule.windowSec * 1000 - Date.now();
  if (left < 5_000) await new Promise((r) => setTimeout(r, left + 100)); // or the count starts again before the request
  // A member's day starts at midnight in Dhaka, six hours before that of the other limits (countAct in src/lib/posts/store.ts).
  for (const ahead of rule.windowSec === 86_400 ? [0, 6] : [0]) await rateLimit({ ...rule, key, cost: rule.limit }, e2eDb(), new Date(Date.now() + ahead * 3600_000));
}

test.describe('network step 3: every address that writes', () => {
  test.skip(({ isMobile }) => !isMobile, 'no screen: once is enough');

  for (const write of WRITES) {
    test(`${write.method} ${write.address}`, async ({ context, baseURL }) => {
      const cleaning: (() => Promise<unknown>)[] = [];
      const after = (clean: () => Promise<unknown>) => void cleaning.unshift(clean);
      try {
        after(async () => cleanUp({ identities: [await identityOf(context)] }));
        const member = await e2eAccount();
        after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
        after(() => cleanPosts({ accounts: [member.accountId] }));
        const signIn = () => context.addCookies([{ ...member.cookie, url: baseURL! }]);

        /** One request, from an address nobody has used, unless it is given; with other headers in place of the page's own. */
        const ask = async ({ ip = testIp(), from = { ...OWN_PAGE, ...sameOrigin(baseURL!, ip) } as Record<string, string>, more = {} } = {}) => {
          const { path, data: made, headers } = await write.make({ member, after });
          const data = made && !Buffer.isBuffer(made) ? { ...made, ...more } : made;
          const response = await context.request.fetch(path, { method: write.method, headers: { 'x-real-ip': ip, ...from, ...headers }, data, maxRedirects: 0 });
          return { status: response.status(), type: response.ok() ? null : ((await response.json().catch(() => ({}))) as { type?: string }).type, retryAfter: response.headers()['retry-after'] };
        };
        const good = async () => expect.soft((await ask()).status, 'a good request').toBeLessThan(300);

        if (write.who === 'member') expect.soft(await ask(), 'nobody signed in').toMatchObject({ status: 401 });
        else await good();
        await signIn();
        await good();

        const { data } = await write.make({ member, after });
        if (data && !Buffer.isBuffer(data)) expect.soft((await ask({ more: { more: 'x'.repeat(300_000) } })).status, 'far more than any page sends').toBe(413);

        for (const from of ELSEWHERE) expect.soft(await ask({ from }), `from elsewhere: ${JSON.stringify(from)}`).toMatchObject({ status: 403, type: 'forbidden' });

        if (write.who === 'member') {
          await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${member.accountId}`;
          expect.soft(await ask(), 'a blocked member').toMatchObject(write.blockedToo ? { type: null } : { status: 403, type: 'blocked' });
          await e2eDb()`update app.account set blocked_at = null, block_reason = null where account_id = ${member.accountId}`;
        }

        const { address, member: ofMember, device } = write.limits;
        const tooMany = { status: 429, retryAfter: expect.stringMatching(/^[1-9]\d*$/) };
        const ip = testIp();
        await useUp(address, ipKey(ip));
        expect.soft(await ask({ ip }), 'over the limit of one network address').toMatchObject(tooMany);
        await good(); // the others are not in its way
        if (ofMember) {
          await useUp(ofMember, member.accountId);
          expect.soft(await ask(), 'over the limit of one member').toMatchObject(tooMany);
        }
        if (device) {
          await useUp(device, (await identityOf(context))!);
          expect.soft(await ask(), 'over the limit of one device').toMatchObject(tooMany);
        }
      } finally {
        for (const clean of cleaning) await clean();
      }
    });
  }
});
