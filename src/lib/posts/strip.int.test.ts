// The strip under a post beside the header of the page it names (docs/specs/network-3-posts, C22, C30).
// It opens the real page functions and compares the strip with the facts they hand to their header.
// It reads and writes nothing. In a release it reads the live map data, so it looks its pages up by
// what it needs of them: no number and no name of the data stands here.

import postgres from 'postgres';
import { createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { STAGE_KEYS, stageChipLabel, type Lang, type StageKey } from '../i18n';
import { translator } from '../i18n/messages';
import type { StripPost } from './strip';
import type { PageKind, PageRef, Strip } from './types';

const reader = vi.hoisted((): { lang: 'bn' | 'en' } => ({ lang: 'bn' }));
vi.mock('@/lib/i18n/server', () => ({ getT: async () => ({ lang: reader.lang, t: translator(reader.lang) }), getLang: async () => reader.lang }));
// The pages with the header of step 1, and without what posts add to them, which may ask who is reading.
vi.stubEnv('DESHMAP_NET_PAGES_FEED', 'on');
vi.stubEnv('DESHMAP_NET_POSTS', '');

const sent: string[] = [];
const sql = postgres(process.env.DATABASE_URL!, { max: 4, onnotice: () => {}, debug: (_connection, query) => void sent.push(query) });
// src/lib/db takes this client when it finds one, so every query is seen.
(globalThis as { __deshmapSql?: unknown }).__deshmapSql = sql;
/** How many times the map's tables were asked (a new connection asks for the types as well). */
const asked = () => sent.filter((query) => query.includes('pub.')).length;

const { PageHeader } = await import('@/components/page/PageHeader');
const { PlaceHeader } = await import('@/components/place/PlaceHeader');
const { RecordStrip } = await import('@/components/posts/RecordStrip');
const { default: WorkPage } = await import('@/app/w/[recordId]/page');
const { default: PlacePage } = await import('@/app/place/[placeId]/page');
const { default: OfficePage } = await import('@/app/office/[officeId]/page');
const { default: FirmPage } = await import('@/app/firm/[firmId]/page');
const { loadCardsAligned } = await import('../data/card');
const { feedClock } = await import('../data/sections');
const { goneRecordId } = await import('./testing');
const { stripsOf } = await import('./strip');

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

/* ───────────── the page ───────────── */

const none = Promise.resolve({});
const PAGE: Record<PageKind, (id: string) => Promise<ReactNode>> = {
  work: (recordId) => WorkPage({ params: Promise.resolve({ recordId }), searchParams: none }),
  place: (placeId) => PlacePage({ params: Promise.resolve({ placeId }), searchParams: none }),
  office: (officeId) => OfficePage({ params: Promise.resolve({ officeId }) }),
  firm: (firmId) => FirmPage({ params: Promise.resolve({ firmId }) }),
};

function find(node: ReactNode, type: unknown): ReactElement<never> | null {
  if (Array.isArray(node)) {
    for (const one of node) {
      const found = find(one as ReactNode, type);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<Record<string, ReactNode>>(node)) return null;
  if (node.type === type) return node as ReactElement<never>;
  return find(Object.values(node.props), type);
}

interface Header {
  id: string;
  name: string;
  facts: ReactNode;
}

/** What the page at this address hands to its header. `sentOn`: it is where the page asked for sends its reader. */
async function headerOf(kind: PageKind, id: string, lang: Lang): Promise<Header & { sentOn: boolean }> {
  reader.lang = lang;
  try {
    const page = await PAGE[kind](id);
    const place = find(page, PlaceHeader);
    const header = find(place ? await PlaceHeader(place.props) : page, PageHeader)!;
    return { ...(header.props as Header), sentOn: false };
  } catch (error) {
    const to = /^NEXT_REDIRECT;\w+;\/\w+\/([^;?]+)/.exec(String((error as { digest?: unknown }).digest))?.[1];
    if (!to) throw error;
    return { ...(await headerOf(kind, decodeURIComponent(to), lang)), sentOn: true };
  }
}

/* ───────────── the strip ───────────── */

const LEAD = { bn: 'নথিতে:', en: 'In the record:' } as const;
const THAT_DAY = { bn: 'সেদিন:', en: 'that day:' } as const;

/** What a reader sees of a drawing: its markup without the tags. */
const text = (node: ReactNode) => renderToStaticMarkup(createElement(Fragment, null, node)).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '');
/** The header writes a dot between two facts; on the strip it is drawn behind the space there. */
const spaced = (line: string) => line.replaceAll('·', ' ');
const drawn = (strip: Strip | null, lang: Lang) => text(createElement(RecordStrip, { strip: strip!, lang, t: translator(lang) }));

const post = (kind: PageKind, id: string, stageThen: StageKey | null = null, planStaleThen: StripPost['planStaleThen'] = false): StripPost => ({ page: { kind, id }, stageThen, planStaleThen });
const strips = (posts: StripPost[], lang: Lang = 'en') => stripsOf(posts, { lang, t: translator(lang) });
const stripOf = async (one: StripPost, lang?: Lang) => (await strips([one], lang))[0];

/* ───────────── pages of each kind, looked up by what the test needs ───────────── */

type Rows = Promise<{ id: string }[]>;
const work = (where: ReturnType<typeof sql>) => sql<{ id: string }[]>`select w.anchor_record_id as id from pub.work w where ${where} limit 1`;
const place = (where: ReturnType<typeof sql>) => sql<{ id: string }[]>`select p.place_id as id from pub.place p where ${where} limit 1`;
const office = (organization: boolean, district: boolean) => sql<{ id: string }[]>`
  select o.office_id::text as id from pub.office o
   where (coalesce(o.organization, '') <> '') = ${organization} and (o.district_id is not null) = ${district} limit 1`;
const firm = (address: boolean) => sql<{ id: string }[]>`select f.firm_id::text as id from pub.firm f where (coalesce(f.address, '') <> '') = ${address} limit 1`;

const PAGES: [what: string, kind: PageKind, look: () => Rows][] = [
  ['a planned work', 'work', () => work(sql`w.stage = 'planned' and not w.plan_stale`)],
  ['an old plan with no tender seen', 'work', () => work(sql`w.stage = 'planned' and w.plan_stale and w.anchor_record_id like 'P-%'`)],
  ['a council’s old plan', 'work', () => work(sql`w.stage = 'planned' and w.plan_stale and w.anchor_record_id like 'L-%'`)],
  ['an open tender', 'work', () => work(sql`w.stage = 'tender_open' and w.closes_at > now() + interval '1 day'`)],
  ['a tender past its closing day', 'work', () => work(sql`w.stage in ('tender_open', 'tender_closed') and w.closes_at < now() - interval '1 day'`)],
  ['a work under way', 'work', () => work(sql`w.stage = 'under_way' and not w.overdue and w.planned_completion > current_date + 1`)],
  ['an overdue work', 'work', () => work(sql`w.stage = 'under_way' and w.overdue`)],
  ['a work whose completion is not published', 'work', () => work(sql`w.stage = 'under_way' and not w.overdue and not w.status_published and w.planned_completion < current_date - 1`)],
  ['a finished work', 'work', () => work(sql`w.stage = 'completed'`)],
  ['a cancelled work', 'work', () => work(sql`w.stage = 'cancelled'`)],
  [
    'a work named by another of its records',
    'work',
    () => sql<{ id: string }[]>`
      select r.record_id as id from (select work_id, anchor_record_id from pub.work where n_records > 1 limit 20) w
        join pub.record r on r.work_id = w.work_id and r.record_id <> w.anchor_record_id limit 1`,
  ],
  ['the country', 'place', () => place(sql`p.tier = 'national'`)],
  ['a division', 'place', () => place(sql`p.tier = 'division'`)],
  ['an upazila', 'place', () => place(sql`p.tier = 'upazila' and p.status = 'current' and p.population > 0`)],
  ['a union, its population not known', 'place', () => place(sql`p.tier = 'union' and p.status = 'current' and p.population is null`)],
  ['a place that was replaced', 'place', () => place(sql`p.status <> 'current' and p.successor_id is not null`)],
  ['a place no longer current that nothing replaced', 'place', () => place(sql`p.status <> 'current' and p.successor_id is null`)],
  ['an office with an organisation and a district', 'office', () => office(true, true)],
  ['an office with a district only', 'office', () => office(false, true)],
  ['an office with an organisation only', 'office', () => office(true, false)],
  ['an office with neither', 'office', () => office(false, false)],
  ['a firm', 'firm', () => firm(true)],
  ['a firm with no address', 'firm', () => firm(false)],
];

describe('the strip says what the page’s own header says, and leads to the page', () => {
  it.for(PAGES)('%s', async ([, kind, look], ctx) => {
    const [found] = await look();
    if (!found) return ctx.skip('no such page in this data');
    for (const lang of ['bn', 'en'] as const) {
      const strip = await stripOf(post(kind, found.id), lang);
      const header = await headerOf(kind, found.id, lang);
      // A page whose header has no fact is named: the line never ends at its colon.
      expect(drawn(strip, lang)).toBe(`${LEAD[lang]} ${spaced(text(header.facts)) || text(header.name)}`);
      const there = await headerOf(kind, decodeURIComponent(strip!.href.split('/').at(-1)!), lang);
      expect(there).toMatchObject({ id: header.id, sentOn: false });
    }
  });

  it('gives a replaced place’s successor, facts and address', async (ctx) => {
    // One that differs from its successor in what a strip says of it, where there is one.
    const [old] = await sql<{ id: string; now: string }[]>`
      select f.place_id as id, f.successor_id as now from pub.place f join pub.place p on p.place_id = f.successor_id
       where f.status <> 'current' order by (f.population is distinct from p.population) desc, (f.parent_id is distinct from p.parent_id) desc limit 1`;
    if (!old) return ctx.skip('no such place in this data');
    expect(await stripOf(post('place', old.id))).toEqual(await stripOf(post('place', old.now)));
  });

  it('is null for a page that is no longer in the data, and only for that one', async () => {
    const [known] = await office(true, true);
    const gone = [post('work', goneRecordId(), 'planned'), post('place', 'UN-no-such-union'), post('office', '9007199254740991'), post('firm', '9007199254740991')];
    for (const { page } of gone) await expect(headerOf(page.kind, page.id, 'en')).rejects.toMatchObject({ digest: expect.stringMatching(/404/) as string });
    const [office0, ...rest] = await strips([post('office', known.id), ...gone]);
    expect(office0).not.toBeNull();
    expect(rest).toEqual([null, null, null, null]);
  });
});

describe('the stage of a work', () => {
  it('is the card’s, whatever the stage: the one a post keeps is read from there', async () => {
    const works = (
      await Promise.all(
        ['planned', 'tender_open', 'tender_closed', 'under_way', 'completed', 'cancelled'].map(
          (stage) => sql<{ id: string; work_id: string }[]>`select anchor_record_id as id, work_id::text as work_id from pub.work where stage = ${stage} limit 50`,
        ),
      )
    ).flat();
    expect(works.length).toBeGreaterThan(100);
    const cards = await loadCardsAligned(works.map((w) => ({ workId: w.work_id })), feedClock().today);
    const own = await strips(works.map((w) => post('work', w.id)));
    expect(own).toEqual(cards.map((card) => ({ kind: 'work', href: `/w/${card!.recordId}`, stage: card!.stage, workType: card!.workType, ...(card!.planStale && { planStale: card!.planStale }) })));
  });

  it.each(['bn', 'en'] as const)('says what it was on the day of the post, when it has changed since (%s)', async (lang) => {
    const [{ id }] = await work(sql`w.stage = 'completed'`);
    const posts = STAGE_KEYS.map((stage) => post('work', id, stage));
    const [unknown, ...known] = await strips([post('work', id), ...posts], lang);
    const today = drawn(unknown, lang);
    expect(known.map((strip) => drawn(strip, lang))).toEqual(
      STAGE_KEYS.map((stage) => (stage === 'completed' ? today : `${today} ${THAT_DAY[lang]} ${stageChipLabel(stage, lang)}`)),
    );
  });

  it('says nothing more when only the plan has grown old since', async (ctx) => {
    const [found] = await work(sql`w.stage = 'planned' and w.plan_stale`);
    if (!found) return ctx.skip('no old plan in this data');
    const [now, fresh, old] = await strips([post('work', found.id), post('work', found.id, 'planned'), post('work', found.id, 'planned', true)]);
    expect(fresh).toEqual(now);
    expect(old).toEqual(now);
  });
});

it('twenty posts of mixed kinds cost one query a kind, and each gets its own strip', async () => {
  const five = async (rows: Rows) => (await rows).map((r) => r.id);
  const ids: Record<PageKind, string[]> = {
    work: await five(sql`select anchor_record_id as id from pub.work limit 5`),
    place: await five(sql`select place_id as id from pub.place limit 5`),
    office: await five(sql`select office_id::text as id from pub.office limit 5`),
    firm: await five(sql`select firm_id::text as id from pub.firm limit 5`),
  };
  // Taken in turns, so that a strip given to the wrong post is seen.
  const pages: PageRef[] = [0, 1, 2, 3, 4].flatMap((i) => (['firm', 'work', 'office', 'place'] as const).map((kind) => ({ kind, id: ids[kind][i] })));
  const alone = [];
  for (const page of pages) alone.push(await stripOf(post(page.kind, page.id)));
  sent.length = 0;
  const together = await strips(pages.map((page) => post(page.kind, page.id)));
  expect(asked()).toBe(4);
  expect(together).toEqual(alone);
  expect(together).not.toContain(null);
});
