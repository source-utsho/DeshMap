import type { APIResponse, BrowserContext } from '@playwright/test';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { adminSignIn, cleanUp, e2eDb, identityOf, sameOrigin, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { newIdentityId } from '../src/lib/identity/token';
import { cleanPosts, refuseLive } from '../src/lib/posts/testing';
import type { PostList } from '../src/lib/posts/types';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 3, checks C12 and C74, against the running site: under a photo everybody reads the union
// it was taken in when the phone knew its position to 1 km, and the upazila alone when it did not; the
// exact spot is in no page and in no answer, for its own member either; and a photo goes with its post
// at the next request. The place is made up: a point on a union's surface, found when the test runs.
// Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'no screen: once is enough');

interface Spot {
  lng: number;
  lat: number;
  union: string;
  unionName: string;
  upazila: string;
  upazilaName: string;
}

/** A point that one union and its upazila hold, and no other place. Beside the middle of the union, which the map has of every place. */
async function madeUpSpot(): Promise<Spot> {
  const [spot] = await e2eDb()<Spot[]>`
    select st_x(x.pt) as lng, st_y(x.pt) as lat, u.place_id as union, u.name_en as "unionName", z.place_id as upazila, z.name_en as "upazilaName"
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_translate(st_pointonsurface(st_intersection(u.geom, z.geom)), 0.0023456, 0.0013579) as pt) x
     where u.tier = 'union' and u.status = 'current' and u.geom is not null and z.tier = 'upazila' and z.status = 'current' and z.geom is not null
       and u.name_en <> z.name_en and u.place_id > 'UN-3'
       and (select count(*) from pub.place o where o.status = 'current' and o.geom is not null
               and o.tier in ('union', 'pourashava', 'upazila', 'city_corporation') and st_intersects(o.geom, x.pt)) = 2
     order by u.place_id limit 1`;
  return spot!;
}

test.describe('network step 3: where a photo was taken', () => {
  let member: E2eAccount;
  let arrive: () => Promise<BrowserContext>;
  const contexts: BrowserContext[] = [];
  const moderators: string[] = [];
  test.beforeEach(async ({ context, browser, baseURL }) => {
    await refuseLive(e2eDb());
    member = await e2eAccount();
    /** Somebody with a browser of their own, signed in as nobody. `context` has the pass of the private preview. */
    const storageState = await context.storageState();
    arrive = async () => {
      const own = await browser.newContext({ baseURL, storageState });
      contexts.push(own);
      return own;
    };
  });
  test.afterEach(async () => {
    if (!member) return; // skipped: nothing was made
    await cleanPosts({ accounts: [member.accountId] });
    await cleanUp({ identities: await Promise.all(contexts.map(identityOf)), moderators });
    await cleanSignup({ accounts: [member.accountId], details: [member] });
    for (const context of contexts.splice(0)) await context.close();
  });

  test('the union or the upazila is read, and the exact spot is nowhere', async ({ baseURL }) => {
    const { lat, lng, ...place } = await madeUpSpot();
    const headers = { ...OWN_PAGE, ...sameOrigin(baseURL!, testIp()) };
    const [phone, visitor] = [await arrive(), await arrive()];
    await phone.addCookies([{ ...member.cookie, url: baseURL! }]);

    /** Both numbers to about a metre: neither may stand in anything the site answers. */
    const numbers = [lat, lng].map((n) => n.toFixed(7).slice(0, -2));
    const searched: string[] = [];
    /** With the status asked for: an address that is not there holds no spot either. */
    const search = async (what: string, response: APIResponse, status = 200) => {
      expect(response.status(), what).toBe(status);
      const text = `${JSON.stringify(response.headers())}\n${(await response.body()).toString('latin1')}`;
      for (const number of numbers) expect(text.includes(number), `${what} holds the spot`).toBe(false);
      searched.push(what);
    };
    /** The pages and answers that show this place. The post's own page joins them once there is one. */
    const ofThePlace = [place.union, place.upazila].flatMap((p) => [`/place/${p}?lang=bn`, `/place/${p}?lang=en`, `/?place=${p}`, `/api/posts/page?kind=place&id=${p}`, `/api/now?place=${p}&reach=upazila`]);
    // Without a post the numbers are in none of them, so afterwards they could only come from it.
    for (const address of ofThePlace) await search(`${address}, before the post`, await visitor.request.get(address, { headers }));

    // The camera's own file says where it was taken, too.
    const picture = await makeJpeg(800, 600, { lat, lng, make: 'SecretPhoneMaker' });
    const photos = [];
    for (const accuracy of [20, 3_000]) {
      const upload = await phone.request.post('/api/posts/photo', { headers: { ...headers, 'content-type': 'image/jpeg' }, data: picture });
      await search('the answer to an upload', upload, 201);
      const now = Date.now();
      photos.push({ photoId: (await upload.json()).photoId, position: { lat, lng, accuracy, at: now - 2_000 }, takenAt: now });
    }
    const say = (data: object) => phone.request.post('/api/posts', { headers, data: { key: newIdentityId(), page: { kind: 'here' }, body: 'e2e photo place', ...data } });
    // Refused first: an answer that says no holds the spot no more than one that says yes.
    const refused = await say({ photos: [photos[0], { ...photos[1], position: { ...photos[1]!.position, accuracy: 5_001 } }] });
    await search('a refusal', refused, 422);
    expect((await refused.json()).type).toBe('too_coarse');
    const said = await say({ photos });
    await search('the answer to the post', said, 201);

    // Everybody reads the place, in both languages, and no more of it.
    const { id } = await said.json();
    const list = async (context: BrowserContext) => {
      const response = await context.request.get(`/api/posts/page?kind=place&id=${place.union}`, { headers });
      await search('the list of posts', response);
      return ((await response.json()) as PostList).posts.find((p) => p.id === id)!;
    };
    const post = await list(visitor);
    expect(post.page).toMatchObject({ kind: 'place', id: place.union });
    expect(post.photos.map((f) => f.rough)).toEqual([false, true]);
    const [exact, rough] = post.photos.map((f) => f.placeEn!);
    expect([exact!.includes(place.unionName), exact!.includes(place.upazilaName)]).toEqual([true, true]);
    expect([rough!.includes(place.unionName), rough!.includes(place.upazilaName)]).toEqual([false, true]);
    expect(post.photos.every((f) => f.placeBn)).toBe(true);
    expect((await list(phone)).mine).toBe(true);

    // The photos as they are served, and every page and answer that shows this place or this post.
    for (const context of [visitor, phone]) {
      const addresses = [
        ...post.photos.flatMap((f) => [`/api/posts/photo/${f.id}?v=${f.v}`, `/api/posts/photo/${f.id}?size=thumb&v=${f.v}`]),
        ...ofThePlace,
        ...['bn', 'en'].map((lang) => `/p/${id}?lang=${lang}`),
        '/me',
      ];
      for (const address of addresses) {
        const response = await context.request.get(address, { headers });
        if (address.startsWith('/api/posts/photo/')) {
          expect(response.headers()['content-type']).toBe('image/webp');
          expect((await response.body()).toString('latin1')).not.toContain('SecretPhoneMaker');
        }
        await search(address, response);
      }
    }
    expect(searched.length).toBeGreaterThan(40);
  });

  test('a photo goes with its post at the next request (C74)', async ({ baseURL }) => {
    const headers = { ...OWN_PAGE, ...sameOrigin(baseURL!, testIp()) };
    const [phone, visitor, console] = [await arrive(), await arrive(), await arrive()];
    await phone.addCookies([{ ...member.cookie, url: baseURL! }]);
    moderators.push(await adminSignIn(console.request, baseURL!));

    const { lat, lng } = await madeUpSpot();
    const upload = await phone.request.post('/api/posts/photo', { headers: { ...headers, 'content-type': 'image/jpeg' }, data: await makeJpeg(640, 480) });
    const { photoId } = await upload.json();
    const now = Date.now();
    const data = { key: newIdentityId(), page: { kind: 'here' }, body: '', photos: [{ photoId, position: { lat, lng, accuracy: 8, at: now }, takenAt: now }] };
    const got = async (context: BrowserContext, more: Record<string, string> = {}) => (await context.request.get(`/api/posts/photo/${photoId}`, { headers: { ...headers, ...more } })).status();
    const everybody = async () => [await got(visitor), await got(phone), await got(console)];
    expect(await everybody(), 'in no post yet').toEqual([404, 200, 404]);
    const said = await phone.request.post('/api/posts', { headers, data });
    const { id } = await said.json();
    expect(await everybody(), 'shown').toEqual([200, 200, 200]);

    const { etag } = (await visitor.request.get(`/api/posts/photo/${photoId}`, { headers })).headers();
    expect(await got(visitor, { 'if-none-match': etag! })).toBe(304);
    await e2eDb()`update app.post set state = 'hidden' where post_id = ${id}`;
    expect(await everybody(), 'hidden').toEqual([404, 200, 200]);
    expect(await got(visitor, { 'if-none-match': etag! }), 'a browser that has it still').toBe(404);
    await e2eDb()`update app.post set state = 'removed', removed_at = now(), removed_rule = 'e2e' where post_id = ${id}`;
    expect(await everybody(), 'removed').toEqual([404, 404, 200]);
    // From another site, it is no picture of theirs to show.
    expect((await visitor.request.get(`/api/posts/photo/${photoId}`, { headers: { 'sec-fetch-site': 'cross-site' } })).status()).toBe(403);
  });
});
