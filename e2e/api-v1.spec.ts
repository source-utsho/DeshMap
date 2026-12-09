import type { APIRequestContext, APIResponse } from '@playwright/test';
import { formatErrors, validateReleasePackage } from '../src/lib/ocds/validate';
import { expect, test } from './fixtures';

// The public API (/api/v1) and the OCDS output, against the live `pub`. Ids are stable warehouse
// place ids (U-166 is Kapasia upazila) or are read off the answers themselves. The API is the same
// on every device, so these run once, in the desktop project.

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the API is the same on every device');
});

async function getJson(request: APIRequestContext, path: string): Promise<{ response: APIResponse; body: Record<string, unknown> }> {
  const response = await request.get(path);
  return { response, body: (await response.json()) as Record<string, unknown> };
}

type Work = { id: string; workId: string; stage: string; precision: number; place: { id: string } | null; workType: string; firm: { id: string } | null; office: { id: string } | null; links: Record<string, string> };
type List = { items: Work[]; nextCursor: string | null; next: string | null };

/** The path and query of an absolute `next` link, to follow it on this test's server. */
const local = (url: string) => url.slice(url.indexOf('/api/'));

test.describe('the API', () => {
  test('says what it offers, and every answer carries CORS, the limit and the data’s date', async ({ page }) => {
    const { response, body } = await getJson(page.request, '/api/v1');
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers['access-control-allow-origin']).toBe('*');
    expect(headers['ratelimit-limit']).toBe('600');
    expect(Number(headers['ratelimit-remaining'])).toBeLessThan(600);
    expect(headers['x-data-built-at']).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(headers['content-type']).toContain('application/json');
    expect(Object.keys(body.endpoints as object)).toEqual(
      expect.arrayContaining(['works', 'work', 'places', 'place', 'placeWorks', 'firm', 'office', 'search', 'ocdsReleases', 'ocdsRelease']),
    );
    expect(body.ocds).toMatchObject({ version: '1.1', ocidPrefix: 'ocds-deshmap-', ocidPrefixRegistered: false });

    const preflight = await page.request.fetch('/api/v1/works', { method: 'OPTIONS', headers: { origin: 'https://example.org', 'access-control-request-method': 'GET' } });
    expect(preflight.status()).toBe(204);
    expect(preflight.headers()['access-control-allow-methods']).toContain('GET');
  });

  test('a place’s works page on through `next`, without repeats, and only from that place', async ({ page }) => {
    let path: string | null = '/api/v1/places/gazipur-kapasia/works?stage=tender_open,under_way&limit=25';
    const seen = new Set<string>();
    let pages = 0;
    while (path && pages < 20) {
      const { response, body } = await getJson(page.request, path);
      expect(response.status(), path).toBe(200);
      const list = body as unknown as List;
      for (const w of list.items) {
        expect(seen.has(w.workId), `${w.id} twice`).toBe(false);
        seen.add(w.workId);
        expect(['tender_open', 'under_way']).toContain(w.stage);
        // Never a work known only at district level ("also somewhere in the district").
        expect(w.precision).toBeLessThanOrEqual(4);
        expect(w.links.html).toMatch(/\/w\/[TCPLG]-/);
      }
      if (list.next) expect(response.headers().link).toContain('rel="next"');
      path = list.next ? local(list.next) : null;
      pages += 1;
    }
    expect(path, 'the list ends').toBeNull();
    expect(seen.size).toBeGreaterThan(0);
  });

  test('filters narrow the list, and a wrong value is refused with the values that would work', async ({ page }) => {
    const { body } = await getJson(page.request, '/api/v1/works?place=gazipur&type=road&limit=20');
    for (const w of (body as unknown as List).items) expect(w.workType).toBe('road');

    for (const [path, says] of [
      ['/api/v1/works?stage=ongoing', 'under_way'],
      ['/api/v1/works?type=roads', 'bridge_culvert'],
      ['/api/v1/works?limit=101', '1 to 100'],
      ['/api/v1/works?cursor=nonsense', 'cursor'],
      ['/api/v1/works?firm=1&office=2', 'one of'],
      ['/api/v1/works?firm=1&stage=under_way', 'no filters'],
    ] as const) {
      const response = await page.request.get(path);
      expect(response.status(), path).toBe(400);
      expect(response.headers()['content-type']).toContain('application/problem+json');
      expect(response.headers()['access-control-allow-origin']).toBe('*');
      expect(((await response.json()) as { detail: string }).detail, path).toContain(says);
    }
    // A cursor from one list is not accepted by another.
    const first = (await getJson(page.request, '/api/v1/works?place=U-166&limit=1')).body as unknown as List;
    expect((await page.request.get(`/api/v1/works?place=gazipur&limit=1&cursor=${first.nextCursor}`)).status()).toBe(400);
  });

  test('one work: every member record id answers with the same work, every published record in it', async ({ page }) => {
    const list = (await getJson(page.request, '/api/v1/places/U-166/works?stage=under_way&limit=5')).body as unknown as List;
    const id = list.items[0].id;
    const work = (await getJson(page.request, `/api/v1/works/${id}`)).body as { id: string; workId: string; records: { recordId: string; kind: string; sourceUrl: string | null }[]; location: { precision: number } };
    expect(work.id).toBe(id);
    expect(work.records.length).toBeGreaterThan(0);
    for (const r of work.records) {
      const again = (await getJson(page.request, `/api/v1/works/${r.recordId}`)).body as { workId: string; id: string; requestedId?: string };
      expect(again.workId).toBe(work.workId);
      expect(again.id).toBe(work.id);
      if (r.recordId !== work.id) expect(again.requestedId).toBe(r.recordId);
    }
    const missing = await page.request.get('/api/v1/works/T-1');
    expect(missing.status()).toBe(404);
    expect(missing.headers()['access-control-allow-origin']).toBe('*');
  });

  test('places: the tree by tier and parent, one place with its numbers and outline', async ({ page }) => {
    const divisions = (await getJson(page.request, '/api/v1/places?tier=division')).body as unknown as { items: { id: string }[]; next: string | null };
    expect(divisions.items).toHaveLength(8);
    expect(divisions.next).toBeNull();
    const districts = (await getJson(page.request, '/api/v1/places?tier=district&parent=DIV-3')).body as unknown as { items: { id: string; tier: string }[] };
    expect(districts.items.length).toBeGreaterThan(5);
    expect(districts.items.every((d) => d.tier === 'district')).toBe(true);
    // Paging a longer list: no repeats.
    const firstPage = (await getJson(page.request, '/api/v1/places?tier=upazila&limit=300')).body as unknown as { items: { id: string }[]; next: string };
    const secondPage = (await getJson(page.request, local(firstPage.next))).body as unknown as { items: { id: string }[] };
    const ids = [...firstPage.items, ...secondPage.items].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);

    const kapasia = (await getJson(page.request, '/api/v1/places/gazipur-kapasia?outline=z6')).body as {
      id: string;
      ancestors: { id: string; tier: string; nameEn: string }[];
      summary: { works: number };
      stats: { byStage: unknown[] };
      children: unknown[];
      outline: { type: string };
    };
    expect(kapasia.id).toBe('U-166');
    expect(kapasia.ancestors.map((a) => a.tier)).toEqual(['national', 'division', 'district']);
    expect(kapasia.ancestors.map((a) => a.nameEn)).toEqual(['Bangladesh', 'Dhaka', 'Gazipur']);
    expect(kapasia.summary.works).toBeGreaterThan(0);
    expect(kapasia.children.length).toBeGreaterThan(5);
    expect(kapasia.outline.type).toMatch(/Polygon$/);
    expect((await page.request.get('/api/v1/places/no-such-place')).status()).toBe(404);
    expect((await page.request.get('/api/v1/places?tier=village')).status()).toBe(400);
  });

  test('firms and offices, and the works of each', async ({ page }) => {
    const list = (await getJson(page.request, '/api/v1/places/U-166/works?stage=completed&limit=20')).body as unknown as List;
    const withFirm = list.items.find((w) => w.firm)!;
    const firm = (await getJson(page.request, `/api/v1/firms/${withFirm.firm!.id}`)).body as { name: string; contracts: number; links: { works: string } };
    expect(firm.contracts).toBeGreaterThan(0);
    const firmWorks = (await getJson(page.request, local(firm.links.works))).body as unknown as List;
    expect(firmWorks.items.length).toBeGreaterThan(0);

    const office = (await getJson(page.request, `/api/v1/offices/${withFirm.office!.id}`)).body as { works: number; links: { works: string } };
    expect(office.works).toBeGreaterThan(0);
    const officeWorks = (await getJson(page.request, `${local(office.links.works)}&limit=3`)).body as unknown as List;
    expect(officeWorks.items).toHaveLength(3);
    if (officeWorks.next) {
      const more = (await getJson(page.request, local(officeWorks.next))).body as unknown as List;
      expect(more.items.map((w) => w.workId)).not.toContain(officeWorks.items[0].workId);
    }
    expect((await page.request.get('/api/v1/firms/1')).status()).toBe(404);
    expect((await page.request.get('/api/v1/offices/abc')).status()).toBe(404);
  });

  test('search finds places in both scripts, and a tender number names its work', async ({ page }) => {
    for (const q of ['কাপাসিয়া', 'Kapasia']) {
      const r = (await getJson(page.request, `/api/v1/search?q=${encodeURIComponent(q)}`)).body as { places: { id: string }[] };
      expect(r.places.map((p) => p.id)).toContain('U-166');
    }
    const work = (await getJson(page.request, '/api/v1/works/T-1082903')).body as { id: string };
    const exact = (await getJson(page.request, '/api/v1/search?q=1082903')).body as { exact: { id: string } | null };
    expect(exact.exact?.id).toBe(work.id);
    expect((await page.request.get('/api/v1/search?q=a')).status()).toBe(400);
  });
});

test.describe('OCDS', () => {
  test('a page of releases is a valid OCDS 1.1 release package, and `links.next` goes on', async ({ page }) => {
    const { response, body } = await getJson(page.request, '/api/v1/ocds/releases?limit=30');
    expect(response.status()).toBe(200);
    const errors = validateReleasePackage(body);
    expect(errors, formatErrors(errors)).toEqual([]);
    const pkg = body as { releases: { ocid: string }[]; links: { next: string }; license: string; publisher: { name: string } };
    expect(pkg.releases).toHaveLength(30);
    expect(pkg.license).toBe('https://creativecommons.org/licenses/by/4.0/');
    expect(pkg.publisher.name).toBe('DeshMap');
    const next = (await getJson(page.request, local(pkg.links.next))).body as { releases: { ocid: string }[] };
    const ocids = new Set(pkg.releases.map((r) => r.ocid));
    expect(next.releases.some((r) => ocids.has(r.ocid))).toBe(false);
  });

  test('one work as a package, by its ocid or any of its record ids; council works are not OCDS', async ({ page }) => {
    const work = (await getJson(page.request, '/api/v1/works/T-1082903')).body as { records: { recordId: string }[] };
    const byRecord = (await getJson(page.request, '/api/v1/ocds/releases/T-1082903')).body as { releases: { ocid: string; id: string; tender: { items: { deliveryLocation?: unknown }[] } }[] };
    const errors = validateReleasePackage(byRecord);
    expect(errors, formatErrors(errors)).toEqual([]);
    const release = byRecord.releases[0];
    expect(release.ocid).toMatch(/^ocds-deshmap-[PTC]-\d+$/);
    expect(work.records.map((r) => r.recordId)).toContain(release.ocid.replace('ocds-deshmap-', ''));
    const byOcid = (await getJson(page.request, `/api/v1/ocds/releases/${release.ocid}`)).body as { releases: { id: string }[] };
    expect(byOcid.releases[0].id).toBe(release.id);

    const council = (await getJson(page.request, '/api/v1/search?q=%E0%A6%B0%E0%A6%BE%E0%A6%B8%E0%A7%8D%E0%A6%A4%E0%A6%BE%E0%A6%AF%E0%A6%BC')).body as { works: { id: string }[] };
    const local_ = council.works.find((w) => w.id.startsWith('L-'));
    if (local_) expect((await page.request.get(`/api/v1/ocds/releases/${local_.id}`)).status()).toBe(404);
    expect((await page.request.get('/api/v1/ocds/releases/ocds-deshmap-T-1')).status()).toBe(404);
  });

  test('the bulk file: /data/download leads to it, it is gzip, and it resumes', async ({ page }) => {
    const index = (await getJson(page.request, '/api/v1')).body as { ocds: { bulk: { bytes: number; sha256: string } | null } };
    test.skip(!index.ocds.bulk, 'no bulk file has been written on this machine (pnpm export:ocds)');
    const redirect = await page.request.get('/data/download', { maxRedirects: 0 });
    expect(redirect.status()).toBe(307);
    expect(redirect.headers().location).toBe('/api/v1/ocds/bulk');

    const head = await page.request.head('/api/v1/ocds/bulk');
    expect(head.status()).toBe(200);
    expect(head.headers()['content-type']).toBe('application/gzip');
    expect(head.headers()['content-disposition']).toMatch(/^attachment; filename="deshmap-ocds-releases-\d{4}-\d{2}-\d{2}\.jsonl\.gz"$/);
    expect(head.headers().etag).toBe(`"${index.ocds.bulk!.sha256}"`);

    const start = await page.request.get('/api/v1/ocds/bulk', { headers: { range: 'bytes=0-1' } });
    expect(start.status()).toBe(206);
    expect(start.headers()['content-range']).toBe(`bytes 0-1/${index.ocds.bulk!.bytes}`);
    expect([...(await start.body())]).toEqual([0x1f, 0x8b]);
    const end = await page.request.get('/api/v1/ocds/bulk', { headers: { range: 'bytes=-5' } });
    expect(end.status()).toBe(206);
    expect((await end.body()).length).toBe(5);
    expect((await page.request.get('/api/v1/ocds/bulk', { headers: { range: `bytes=${index.ocds.bulk!.bytes}-` } })).status()).toBe(416);
  });
});

test.describe('rate limit', () => {
  test('past 600 requests in ten minutes a visitor is told to wait, with CORS still on', async ({ page }) => {
    test.slow();
    // A visitor of its own (the app reads Cloudflare's header for the address), so other tests keep theirs.
    const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
    const headers = { 'cf-connecting-ip': ip };
    const statuses: number[] = [];
    // Windows are fixed ten-minute slots: if one ends during the test the count starts again, so
    // keep asking until refused (at most twice the limit) rather than expecting exactly the 601st.
    while (!statuses.includes(429) && statuses.length < 1250) {
      const answers = await Promise.all(Array.from({ length: 50 }, () => page.request.get('/api/v1/works/T-1', { headers })));
      statuses.push(...answers.map((a) => a.status()));
    }
    expect(statuses.slice(0, 600).every((s) => s === 404), 'the first 600 are answered').toBe(true);
    expect(statuses).toContain(429);
    const refused = await page.request.get('/api/v1', { headers });
    expect(refused.status()).toBe(429);
    expect(Number(refused.headers()['retry-after'])).toBeGreaterThan(0);
    expect(refused.headers()['access-control-allow-origin']).toBe('*');
    expect(((await refused.json()) as { type: string }).type).toBe('rate_limited');
  });
});
