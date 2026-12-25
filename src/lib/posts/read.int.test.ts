// What a page lists, one post at its own address, and what no answer holds (docs/specs/network-3-posts,
// C18, C30, C36, C73). The test database has no `pub`, so each test makes a small country of its own,
// with invented places, works and people, in a transaction that is rolled back.

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { slowed } from '../../test/slowed';
import type { Sql } from '../db';
import { MAX_FEED_PAGES, MAX_FEED_PAGES_COUNTRY, sealCursor } from '../data/cursor-seal';
import { memberMark } from './mark';
import { getPost, ownPosts, POSTS_PAGE, postsCount, postsOfPage, postViews, type PostViewer } from './read';
import type { StripPost } from './strip';
import { goneRecordId, seedComment, seedMember, seedPost, type SeedPost } from './testing';
import type { PageKind, PageRef, PostList, PostView } from './types';

const db = testSql() as unknown as Sql;
afterAll(async () => {
  await db.end({ timeout: 5 });
});

/* ───────────── a small country ───────────── */

/** Only the columns that read.ts and placeWhere() read, named and typed as etl/build makes them. */
const PUB = `
  create schema pub;
  create table pub.place (place_id text primary key, tier text not null, parent_id text, district_id text, division_id text,
                          name_bn text not null, name_en text not null, status text not null default 'current', successor_id text);
  create table pub.office (office_id bigint primary key, name text);
  create table pub.firm (firm_id bigint primary key, name text);
  create table pub.work (work_id bigint primary key, anchor_record_id text, headline_bn text, headline_en text, title_en text, title_bn text,
                         office_id bigint, firm_id bigint);
  create table pub.record (record_id text primary key, work_id bigint not null);
  create table pub.work_place (work_id bigint not null, seq smallint not null, union_id text, upazila_id text, district_id text, primary key (work_id, seq));

  insert into pub.place values
    ('BD', 'national', null, null, null, 'বাংলাদেশ', 'Bangladesh'),
    ('DIV-1', 'division', 'BD', null, null, 'পুবাল', 'Pubal'),
    ('D-1', 'district', 'DIV-1', 'D-1', 'DIV-1', 'নদীপুর', 'Nadipur'),
    ('D-2', 'district', 'DIV-1', 'D-2', 'DIV-1', 'চরপুর', 'Charpur'),
    ('U-1', 'upazila', 'D-1', 'D-1', 'DIV-1', 'আলোপাড়া', 'Alopara'),
    ('UN-1', 'union', 'U-1', 'D-1', 'DIV-1', 'শিমুলতলী', 'Shimultoli'),
    ('UN-2', 'union', 'U-1', 'D-1', 'DIV-1', 'বকুলতলী', 'Bokultoli'),
    ('PS-1', 'pourashava', 'U-1', 'D-1', 'DIV-1', 'আলোপাড়া পৌরসভা', 'Alopara Pourashava'),
    ('CC-1', 'city_corporation', 'D-1', 'D-1', 'DIV-1', 'নদীপুর সিটি কর্পোরেশন', 'Nadipur City Corporation');
  -- A union that became the pourashava.
  insert into pub.place values ('UN-9', 'union', 'U-1', 'D-1', 'DIV-1', 'পুরান আলোপাড়া', 'Old Alopara', 'converted', 'PS-1');
  insert into pub.office values (11, 'Local Government Engineering Department, Nadipur'), (12, 'স্থানীয় সরকার প্রকৌশল অধিদপ্তর');
  -- An office and a firm of one number are two pages.
  insert into pub.office values (21, 'Public Works Department, Nadipur');
  insert into pub.firm values (21, 'M/S Shapla Traders');
  insert into pub.work values
    (1, 'C-101', 'শিমুলতলীতে রাস্তা পাকা করা', 'Road paving in Shimultoli', 'Improvement of a road by BC', null, 11, 21),
    (2, 'T-102', 'দুই ইউনিয়নের সেতু', 'A bridge between two unions', null, null, 11, null),
    (3, 'P-103', 'আসবাব কেনা', 'Buying furniture', null, null, 12, null),
    (4, 'T-104', null, null, null, 'চরপুরের ঘাট', 12, 21);
  insert into pub.record values ('P-101', 1), ('T-101', 1), ('C-101', 1), ('T-102', 2), ('P-103', 3), ('T-104', 4), ('L-104', 4);
  insert into pub.work_place values
    (1, 1, 'UN-1', 'U-1', 'D-1'),
    (2, 1, 'UN-1', 'U-1', 'D-1'), (2, 2, 'UN-2', 'U-1', 'D-1'),
    (4, 1, null, null, 'D-2');
`;

type Options = Omit<SeedPost, 'accountId' | 'page'> & { by?: string | null };

interface Country {
  db: Sql;
  /** A post by a name of its own, a minute newer than the one before it. */
  post(name: string, page: PageRef, options?: Options): Promise<string>;
  id(name: string): string;
  /** The names of these posts, in their order. */
  names(posts: PostView[]): string[];
  /** The names of the posts a page lists, in its order. */
  on(page: PageRef, viewer?: PostViewer): Promise<string[]>;
}

const START = Date.UTC(2026, 11, 1, 6);

async function inCountry<T>(body: (c: Country) => Promise<T>, client: Sql = db): Promise<T> {
  return (await client.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await t.unsafe(PUB);
    const made: Record<string, string> = {};
    const names = (posts: PostView[]) => posts.map((p) => Object.keys(made).find((name) => made[name] === p.id) ?? `? ${p.id}`);
    const out = await body({
      db: t,
      async post(name, page, { by = null, ...options } = {}) {
        const createdAt = new Date(START + Object.keys(made).length * 60_000);
        return (made[name] = (await seedPost({ accountId: by, page, createdAt, ...options }, t)).postId);
      },
      id: (name) => made[name]!,
      names,
      async on(page, viewer = null) {
        const list = await postsOfPage(page, { viewer }, t);
        expect(list, 'one request holds them all').toMatchObject({ next: null });
        return names(list!.posts);
      },
    });
    await tx.rollback();
    return out;
  })) as T;
}

const page = (kind: PageKind, id: string): PageRef => ({ kind, id });
const work = (id: string) => page('work', id);
const place = (id: string) => page('place', id);

/** One post of every kind of page, oldest first; the name says where it was posted. */
async function onePerPage({ post }: Country): Promise<void> {
  await post('work 1', work('C-101'));
  await post('work 2', work('T-102'));
  await post('work 3', work('P-103'));
  await post('work 4', work('T-104'));
  for (const id of ['BD', 'DIV-1', 'D-1', 'D-2', 'U-1', 'UN-1', 'UN-2', 'PS-1']) await post(id, place(id));
  await post('old union', place('UN-9'));
  await post('office', page('office', '11'));
  await post('firm', page('firm', '21'));
  await post('office 21', page('office', '21'));
}

/** Newest first: what stands on each page after onePerPage(). */
const ON_PAGE: [PageRef, string[]][] = [
  [work('C-101'), ['work 1']],
  [work('T-102'), ['work 2']],
  [work('P-103'), ['work 3']],
  [work('T-104'), ['work 4']],
  [place('BD'), ['BD', 'work 4', 'work 3', 'work 2', 'work 1']],
  [place('DIV-1'), ['DIV-1', 'work 4', 'work 2', 'work 1']],
  [place('D-1'), ['D-1', 'work 2', 'work 1']],
  [place('D-2'), ['D-2', 'work 4']],
  [place('U-1'), ['U-1', 'work 2', 'work 1']],
  [place('UN-1'), ['UN-1', 'work 2', 'work 1']],
  [place('UN-2'), ['UN-2', 'work 2']],
  [place('PS-1'), ['old union', 'PS-1']],
  [page('office', '11'), ['office', 'work 2', 'work 1']],
  [page('office', '12'), ['work 4', 'work 3']],
  [page('firm', '21'), ['firm', 'work 4', 'work 1']],
  [page('office', '21'), ['office 21']],
];

/* ───────────── lists ───────────── */

describe('the posts a page lists', () => {
  it('are its own and, for a place, an office and a firm, those of its works: each once, newest first', async () => {
    await inCountry(async (c) => {
      await onePerPage(c);
      for (const [ref, names] of ON_PAGE) expect(await c.on(ref), `${ref.kind} ${ref.id}`).toEqual(names);
    });
  });

  it('are counted by the same condition', async () => {
    await inCountry(async (c) => {
      await onePerPage(c);
      for (const [ref, names] of ON_PAGE) expect(await postsCount(ref, c.db), `${ref.kind} ${ref.id}`).toBe(names.length);
      await c.db`update app.post set state = 'hidden' where post_id = ${c.id('work 1')}`;
      expect(await postsCount(place('U-1'), c.db)).toBe(2);
    });
  });

  it('are a work’s whichever of its records they name, and whichever of them the page is asked by', async () => {
    await inCountry(async (c) => {
      await c.post('as a plan', work('P-101'));
      await c.post('as a tender', work('T-101'));
      await c.post('as a contract', work('C-101'));
      await c.post('of another work', work('T-102'));
      const all = ['as a contract', 'as a tender', 'as a plan'];
      for (const id of ['P-101', 'T-101', 'C-101']) expect(await c.on(work(id)), id).toEqual(all);
      expect(await c.on(page('firm', '21'))).toEqual(all);
      // Each says the page it is for by the work's own address, so a page knows its own posts.
      const list = await postsOfPage(place('UN-1'), {}, c.db);
      expect(list!.posts.map((p) => p.page.id)).toEqual(['T-102', 'C-101', 'C-101', 'C-101']);
    });
  });

  it('of a place that replaced another are that one’s too, under its own name', async () => {
    await inCountry(async (c) => {
      await c.post('before', place('UN-9'));
      await c.post('after', place('PS-1'));
      // The old address leads to the new page.
      for (const id of ['PS-1', 'UN-9']) {
        const list = await postsOfPage(place(id), {}, c.db);
        expect(c.names(list!.posts), id).toEqual(['after', 'before']);
        for (const post of list!.posts) expect(post.page).toEqual({ kind: 'place', id: 'PS-1', titleBn: 'আলোপাড়া পৌরসভা', titleEn: 'Alopara Pourashava', gone: false });
        expect(await postsCount(place(id), c.db), id).toBe(2);
      }
    });
  });

  it('are never hidden, waiting or removed ones, not for their author either', async () => {
    await inCountry(async (c) => {
      const author = await seedMember({}, c.db);
      const ref = work('C-101');
      await c.post('public', ref, { by: author });
      for (const state of ['waiting', 'hidden', 'removed'] as const) await c.post(state, ref, { by: author, state });
      await c.post('clock run out', ref, { by: author, clockDueAt: new Date(Date.now() - 1000) });
      await c.post('clock running', ref, { by: author, clockDueAt: new Date(Date.now() + 3_600_000) });
      for (const viewer of [null, { accountId: author }]) {
        for (const at of [ref, place('UN-1'), place('BD'), page('office', '11'), page('firm', '21')]) expect(await c.on(at, viewer), `${at.kind} ${at.id}`).toEqual(['clock running', 'public']);
      }
      expect(await postsCount(ref, c.db)).toBe(2);
    });
  });

  it('are none once the record, the place, the office or the firm is gone', async () => {
    await inCountry(async (c) => {
      const gone = [work(goneRecordId()), place('U-999'), page('office', '999'), page('firm', '999')];
      for (const ref of gone) await c.post(`on ${ref.kind}`, ref);
      for (const ref of [...gone, place('BD')]) {
        expect(await postsOfPage(ref, {}, c.db), `${ref.kind} ${ref.id}`).toEqual({ posts: [], next: null });
        expect(await postsCount(ref, c.db), `${ref.kind} ${ref.id}`).toBe(0);
      }
      // An id of the wrong form is asked of nobody.
      for (const ref of [work('T-0'), work("' or true"), place('nadipur'), page('office', '1.5'), page('firm', '-21')]) {
        expect(await postsOfPage(ref, {}, noDatabase), ref.id).toEqual({ posts: [], next: null });
        expect(await postsCount(ref, noDatabase), ref.id).toBe(0);
      }
    });
  });

  it('can be the latest few', async () => {
    await inCountry(async (c) => {
      await onePerPage(c);
      const latest = await postsOfPage(place('BD'), { limit: 3 }, c.db);
      expect(c.names(latest!.posts)).toEqual(['BD', 'work 4', 'work 3']);
    });
  });
});

/** A database that is not there to be asked. */
const noDatabase = (() => {
  throw new Error('the database was asked');
}) as unknown as Sql;

/* ───────────── twenty at a time ───────────── */

/** `n` posts on one page, a second apart, straight into the table: the newest is `n`. */
async function many(t: Sql, ref: PageRef, n: number): Promise<void> {
  await t`
    insert into app.post (post_id, page_kind, page_id, title_bn, title_en, body, created_at)
    select lpad(i::text, 22, '0'), ${ref.kind}, ${ref.id}, 'পাতা', 'page', i::text, '2026-12-01T06:00:00Z'::timestamptz + i * interval '1 second'
      from generate_series(1, ${n}::int) i`;
}

/** Follows a list to its end: the words of its posts (their numbers), request by request. */
async function requests(t: Sql, ref: PageRef): Promise<{ pages: number[][]; ended: boolean }> {
  const pages: number[][] = [];
  let cursor: string | null = null;
  for (;;) {
    const list: PostList = (await postsOfPage(ref, { cursor }, t))!;
    pages.push(list.posts.map((p) => Number(p.body)));
    if (!list.next) return { pages, ended: list.ended === true };
    cursor = list.next;
  }
}

describe('a long list', () => {
  it('comes 20 at a time and ends after ten requests: the page’s newest 200', async () => {
    await inCountry(async (c) => {
      await many(c.db, work('C-101'), 215);
      const { pages, ended } = await requests(c.db, work('C-101'));
      expect(POSTS_PAGE).toBe(20);
      expect(pages.map((p) => p.length)).toEqual(Array(MAX_FEED_PAGES).fill(20));
      expect(pages.flat()).toEqual(Array.from({ length: 200 }, (_, i) => 215 - i));
      expect(ended).toBe(true);
      // Nobody gets more at once.
      expect((await postsOfPage(work('C-101'), { limit: 100 }, c.db))!.posts).toHaveLength(20);
      // All are counted, the older ones too.
      expect(await postsCount(work('C-101'), c.db)).toBe(215);
    });
  });

  it('of the whole country ends after five', async () => {
    await inCountry(async (c) => {
      await many(c.db, work('C-101'), 130);
      const { pages, ended } = await requests(c.db, place('BD'));
      expect(pages.map((p) => p.length)).toEqual(Array(MAX_FEED_PAGES_COUNTRY).fill(20));
      expect(ended).toBe(true);
      expect((await requests(c.db, place('DIV-1'))).pages.flat()).toHaveLength(130);
    });
  });

  it('says it goes on only when it does', async () => {
    await inCountry(async (c) => {
      await many(c.db, work('C-101'), 200);
      expect(await requests(c.db, work('C-101'))).toMatchObject({ pages: { length: 10 }, ended: false });
      await c.db`delete from app.post where body::int > 20`;
      expect(await postsOfPage(work('C-101'), {}, c.db)).toMatchObject({ posts: { length: 20 }, next: null });
      await c.db`delete from app.post`;
      expect(await postsOfPage(work('C-101'), {}, c.db)).toEqual({ posts: [], next: null });
    });
  });

  it('shows posts of one moment once each', async () => {
    await inCountry(async (c) => {
      await many(c.db, work('C-101'), 45);
      await c.db`update app.post set created_at = '2026-12-01T06:00:00.123Z'`;
      const { pages } = await requests(c.db, work('C-101'));
      expect(pages.map((p) => p.length)).toEqual([20, 20, 5]);
      expect(new Set(pages.flat()).size).toBe(45);
    });
  });

  it('keeps the microseconds of a time, which a date in JavaScript drops', async () => {
    // A connection of its own: the other one has plans for the column as it is.
    const client = testSql() as unknown as Sql;
    await inCountry(async (c) => {
      // The table keeps milliseconds today; a finer column would not break a list.
      await c.db`alter table app.post alter column created_at type timestamptz(6)`;
      await many(c.db, work('C-101'), 45);
      await c.db`update app.post set created_at = '2026-12-01T06:00:00.123Z'::timestamptz + body::int * interval '1 microsecond'`;
      expect((await requests(c.db, work('C-101'))).pages.flat()).toEqual(Array.from({ length: 45 }, (_, i) => 45 - i));
    }, client).finally(() => client.end({ timeout: 5 }));
  });

  it('goes on where it stopped when posts come and go meanwhile', async () => {
    await inCountry(async (c) => {
      await many(c.db, work('C-101'), 60);
      const first = (await postsOfPage(work('C-101'), {}, c.db))!;
      await c.post('new', work('C-101'), { createdAt: new Date() });
      await c.db`update app.post set state = 'hidden' where body in ('41', '40', '39')`;
      const second = (await postsOfPage(work('C-101'), { cursor: first.next }, c.db))!;
      expect(second.posts.map((p) => Number(p.body))).toEqual(Array.from({ length: 20 }, (_, i) => 38 - i));
    });
  });

  it('refuses a cursor that is forged, edited or of another list', async () => {
    await inCountry(async (c) => {
      await many(c.db, work('C-101'), 45);
      const next = (await postsOfPage(work('C-101'), {}, c.db))!.next!;
      const [raw, depth, seal] = next.split('.');
      const elsewhere = (await postsOfPage(place('UN-1'), {}, c.db))!.next!;
      // Sealed by us for this very list, but holding something else than where a list stopped.
      const holding = (value: unknown) => sealCursor(Buffer.from(JSON.stringify(value)).toString('base64url'), 'work:C-101:posts', 1)!;
      expect(await postsOfPage(work('C-101'), { cursor: next }, c.db)).toMatchObject({ posts: { length: 20 } });
      for (const cursor of [
        'AAAAAAAAAAAA',
        `${raw}.1.${'A'.repeat(22)}`,
        `${raw}.${Number(depth) + 1}.${seal}`,
        `x${next}`,
        elsewhere,
        holding(['2026-12-01T06:00:00.000000Z']),
        holding(['yesterday', '0'.repeat(22)]),
        holding(['2026-12-01T06:00:00.000000Z', 7]),
        holding({ at: 1 }),
      ])
        expect(await postsOfPage(work('C-101'), { cursor }, c.db), cursor).toBeNull();
      // The same page by another of its record ids is another list to the seal; so is an office's to the firm of its number.
      expect(await postsOfPage(work('T-101'), { cursor: next }, c.db)).toBeNull();
      const ofOffice = sealCursor(raw!, 'office:21:posts', 1)!;
      expect(await postsOfPage(page('office', '21'), { cursor: ofOffice }, c.db)).toMatchObject({ posts: [] });
      expect(await postsOfPage(page('firm', '21'), { cursor: ofOffice }, c.db)).toBeNull();
    });
  });
});

/* ───────────── a post as a reader gets it ───────────── */

const only = async (c: Country, ref: PageRef, viewer: PostViewer = null) => (await postsOfPage(ref, { viewer }, c.db))!.posts[0]!;

describe('a post', () => {
  it('carries the title its page has now', async () => {
    await inCountry(async (c) => {
      await onePerPage(c);
      const titles = Object.fromEntries(
        (
          await Promise.all(['work 1', 'work 4', 'BD', 'DIV-1', 'D-1', 'U-1', 'UN-1', 'PS-1', 'office', 'firm'].map(async (name) => [name, await getPost(c.id(name), null, c.db)] as const))
        ).map(([name, post]) => [name, [(post as PostView).page.titleBn, (post as PostView).page.titleEn, (post as PostView).page.gone]]),
      );
      expect(titles).toEqual({
        'work 1': ['শিমুলতলীতে রাস্তা পাকা করা', 'Road paving in Shimultoli', false],
        'work 4': ['চরপুরের ঘাট', 'চরপুরের ঘাট', false], // no headline: the title in the record
        BD: ['বাংলাদেশ', 'Bangladesh', false],
        'DIV-1': ['পুবাল বিভাগ', 'Pubal Division', false],
        'D-1': ['নদীপুর জেলা', 'Nadipur District', false],
        'U-1': ['আলোপাড়া উপজেলা', 'Alopara Upazila', false],
        'UN-1': ['শিমুলতলী ইউনিয়ন', 'Shimultoli Union', false],
        'PS-1': ['আলোপাড়া পৌরসভা', 'Alopara Pourashava', false],
        office: ['Local Government Engineering Department, Nadipur', 'Local Government Engineering Department, Nadipur', false],
        firm: ['M/S Shapla Traders', 'M/S Shapla Traders', false],
      });
      // An office known by its Bangla name reads in English on an English page.
      await c.post('office 12', page('office', '12'));
      expect(((await getPost(c.id('office 12'), null, c.db)) as PostView).page).toMatchObject({ titleBn: 'স্থানীয় সরকার প্রকৌশল অধিদপ্তর', titleEn: 'Local Government Engineering Department' });
    });
  });

  it('keeps the stage its work had that day, for the strip under it', async () => {
    await inCountry(async (c) => {
      await c.post('on a work', work('P-101'), { stageThen: 'planned', planStaleThen: true });
      await c.post('on a place', place('UN-2'));
      await c.post('on a council’s line', work('L-104'), { stageThen: 'planned', planStaleThen: true });
      for (const [name, ref, then] of [
        ['on a work', work('C-101'), { stageThen: 'planned', planStaleThen: true }],
        ['on a place', place('UN-2'), { stageThen: null, planStaleThen: false }],
        // The words go by the record the post names, not by the tender that is the work's main record now.
        ['on a council’s line', work('T-104'), { page: { id: 'T-104' }, stageThen: 'planned', planStaleThen: 'council' }],
      ] as const) {
        expect((await only(c, ref)) satisfies StripPost, name).toMatchObject(then);
        expect(await getPost(c.id(name), null, c.db), name).toMatchObject(then);
      }
    });
  });

  it('stands under the name its member has now, with the member’s colour', async () => {
    await inCountry(async (c) => {
      const author = await seedMember({ displayName: 'e2e Old Name' }, c.db);
      await c.post('hers', work('C-101'), { by: author });
      expect(await only(c, work('C-101'))).toMatchObject({ name: 'e2e Old Name', mark: memberMark(author), mine: false });
      await c.db`update app.account set display_name = 'e2e নতুন নাম' where account_id = ${author}`;
      expect(await only(c, work('C-101'))).toMatchObject({ name: 'e2e নতুন নাম', mark: memberMark(author) });
      // She leaves and lets it stay up.
      await c.db`delete from app.account where account_id = ${author}`;
      expect(await only(c, work('C-101'), { accountId: author })).toMatchObject({ name: null, mark: null, mine: false });
    });
  });

  it('knows its own author and what this reader likes, and tells nobody else', async () => {
    await inCountry(async (c) => {
      const [author, reader, third] = await Promise.all([seedMember({}, c.db), seedMember({}, c.db), seedMember({}, c.db)]);
      await c.post('liked', work('C-101'), { by: author, likeCount: 2 });
      for (const accountId of [reader, third]) await c.db`insert into app.post_like (post_id, account_id) values (${c.id('liked')}, ${accountId})`;
      expect(await only(c, work('C-101'), { accountId: author })).toMatchObject({ mine: true, likes: 2, liked: false });
      expect(await only(c, work('C-101'), { accountId: reader })).toMatchObject({ mine: false, likes: 2, liked: true });
      expect(await only(c, work('C-101'))).toMatchObject({ mine: false, likes: 2, liked: false });
    });
  });

  it('counts the comments everybody can see', async () => {
    await inCountry(async (c) => {
      const postId = await c.post('discussed', work('C-101'));
      await c.post('beside it', work('T-102'));
      await seedComment({ postId: c.id('beside it'), accountId: null }, c.db);
      for (const state of ['public', 'public', 'public', 'waiting', 'hidden', 'removed'] as const) await seedComment({ postId, accountId: null, state }, c.db);
      await seedComment({ postId, accountId: null, clockDueAt: new Date(Date.now() - 1000) }, c.db);
      await seedComment({ postId, accountId: null, clockDueAt: new Date(Date.now() + 3_600_000) }, c.db);
      expect((await only(c, work('C-101'))).comments).toBe(4);
      expect(((await getPost(postId, null, c.db)) as PostView).comments).toBe(4);
    });
  });

  it('shows its photos in their order, and says in words where each was taken', async () => {
    await inCountry(async (c) => {
      const takenAt = new Date('2026-12-01T05:58:00Z');
      const { postId, photos } = await seedPost(
        {
          accountId: null,
          page: work('C-101'),
          photos: [
            { tag: 'during', placeId: 'UN-1', takenAt, atSite: true },
            { placeId: 'U-1', rough: true, takenAt },
            { placeId: 'UN-9', takenAt }, // that union is the pourashava now
            { placeId: 'UN-404', takenAt }, // and this place is gone
          ],
        },
        c.db,
      );
      await seedPost({ accountId: null, page: work('T-102'), photos: [{ placeId: 'UN-2' }, { placeId: 'CC-1' }] }, c.db);
      const size = { width: 1600, height: 1200, thumbWidth: 480, thumbHeight: 360 };
      const post = await only(c, work('C-101'));
      expect(post.id).toBe(postId);
      expect(post.photos).toEqual([
        { id: photos[0]!.photoId, v: expect.any(String), ...size, tag: 'during', placeBn: 'শিমুলতলী ইউনিয়ন, আলোপাড়া উপজেলা', placeEn: 'Shimultoli Union, Alopara Upazila', rough: false, atSite: true },
        { id: photos[1]!.photoId, v: expect.any(String), ...size, tag: null, placeBn: 'আলোপাড়া উপজেলা', placeEn: 'Alopara Upazila', rough: true, atSite: false },
        { id: photos[2]!.photoId, v: expect.any(String), ...size, tag: null, placeBn: 'আলোপাড়া পৌরসভা, আলোপাড়া উপজেলা', placeEn: 'Alopara Pourashava, Alopara Upazila', rough: false, atSite: false },
        { id: photos[3]!.photoId, v: expect.any(String), ...size, tag: null, placeBn: null, placeEn: null, rough: false, atSite: false },
      ]);
      // A city corporation says where it is by itself; the district around it is not named.
      expect((await only(c, work('T-102'))).photos.map((f) => f.placeEn)).toEqual(['Bokultoli Union, Alopara Upazila', 'Nadipur City Corporation']);
    });
  });

  it('is read with its photos in one look, so it is never shown without them', async () => {
    await inCountry(async (c) => {
      const id = await c.post('with photos', work('C-101'), { body: '', photos: [{ placeId: 'UN-1' }, { placeId: 'UN-1' }] });
      let asked = 0;
      const counted = new Proxy(c.db, { apply: (target, self, args) => (asked++, Reflect.apply(target, self, args)) });
      expect((await postViews([id], null, counted))[0]!.photos).toHaveLength(2);
      expect(asked).toBe(1);
    });
  });

  it('gives a photo another address when its picture is another one', async () => {
    await inCountry(async (c) => {
      await c.post('blurred', work('C-101'), { photos: [{ placeId: 'UN-1' }, { placeId: 'UN-1' }] });
      const before = (await only(c, work('C-101'))).photos.map((f) => f.v);
      expect(new Set(before).size).toBe(2);
      for (const v of before) expect(v).toMatch(/^[A-Za-z0-9_-]{8}$/);
      const name = `zz/${'z'.repeat(32)}`;
      await c.db`update app.post_photo set stored_name = ${name} where post_id = ${c.id('blurred')} and seq = 1`;
      const after = (await only(c, work('C-101'))).photos.map((f) => f.v);
      expect(after[0]).not.toBe(before[0]);
      expect(after[1]).toBe(before[1]);
      expect(name).not.toContain(after[0]);
    });
  });

  it('holds what a screen needs and nothing more', async () => {
    await inCountry(async (c) => {
      const [author, reader] = await Promise.all([seedMember({}, c.db), seedMember({}, c.db)]);
      await c.post('whole', work('C-101'), { by: author, clockDueAt: new Date(Date.now() + 3_600_000), reportRound: 3, photos: [{ placeId: 'UN-1', clear: true, spot: Buffer.from('a spot nobody may read, thirty bytes or more') }] });
      await c.db`insert into app.post_like (post_id, account_id) values (${c.id('whole')}, ${reader})`;
      const list = await postsOfPage(work('C-101'), { viewer: { accountId: reader } }, c.db);
      const post = list!.posts[0]!;
      expect(Object.keys(post).sort()).toEqual(['at', 'body', 'comments', 'id', 'liked', 'likes', 'mark', 'mine', 'name', 'page', 'photos', 'planStaleThen', 'readAt', 'stageThen', 'state']);
      expect(Object.keys(post.page).sort()).toEqual(['gone', 'id', 'kind', 'titleBn', 'titleEn']);
      expect(Object.keys(post.photos[0]!).sort()).toEqual(['atSite', 'height', 'id', 'placeBn', 'placeEn', 'rough', 'tag', 'thumbHeight', 'thumbWidth', 'v', 'width']);
      const [photo] = await c.db<{ stored_name: string; clear_name: string }[]>`select stored_name, clear_name from app.post_photo where post_id = ${post.id}`;
      const answer = JSON.stringify([list, await getPost(post.id, { accountId: author }, c.db)]);
      for (const secret of [author, reader, photo!.stored_name, photo!.clear_name, 'UN-1', 'spot']) expect(answer).not.toContain(secret);
    });
  });
});

/* ───────────── one post at its own address ───────────── */

describe('a post at its own address', () => {
  it('is what a list shows of it', async () => {
    await inCountry(async (c) => {
      const author = await seedMember({}, c.db);
      const id = await c.post('public', work('T-101'), { by: author, body: 'রাস্তাটি ভালো হয়েছে', photos: [{ placeId: 'UN-1' }] });
      const post = await getPost(id, { accountId: author }, c.db);
      // Of two readings the later one is the newer.
      const listed = await only(c, place('U-1'), { accountId: author });
      expect(listed.readAt).toBeGreaterThanOrEqual((post as PostView).readAt);
      expect(post).toEqual({ ...listed, readAt: (post as PostView).readAt });
      expect(post).toMatchObject({ id, state: 'public', mine: true, at: new Date(START).toISOString(), body: 'রাস্তাটি ভালো হয়েছে', page: { kind: 'work', id: 'C-101' }, photos: [{ placeEn: 'Shimultoli Union, Alopara Upazila' }] });
      // A like that is given while the answer is on its way is newer than the answer.
      const slow = slowed(c.db);
      const [view] = await postViews([id], null, slow.db);
      expect(view!.readAt).toBeLessThanOrEqual(slow.asked.at(-1)!);
    });
  });

  it('is whole for its author while it waits or is hidden; to others it is hidden, or not there at all', async () => {
    await inCountry(async (c) => {
      const [author, other] = await Promise.all([seedMember({}, c.db), seedMember({}, c.db)]);
      const posts: [string, Options, 'waiting' | 'hidden', 'hidden' | null][] = [
        ['waiting', { state: 'waiting' }, 'waiting', null],
        ['hidden', { state: 'hidden' }, 'hidden', 'hidden'],
        ['clock run out', { clockDueAt: new Date(Date.now() - 1000) }, 'hidden', 'hidden'],
        ['hidden, clock run out', { state: 'hidden', clockDueAt: new Date(Date.now() - 1000) }, 'hidden', 'hidden'],
        ['waiting, clock run out', { state: 'waiting', clockDueAt: new Date(Date.now() - 1000) }, 'waiting', null],
      ];
      for (const [name, options, state, toOthers] of posts) {
        const id = await c.post(name, work('C-101'), { by: author, body: name, photos: [{ placeId: 'UN-1' }], ...options });
        await seedComment({ postId: id, accountId: other }, c.db);
        const own = (await getPost(id, { accountId: author }, c.db)) as PostView;
        // Its comments are hidden with it.
        expect(own, name).toMatchObject({ id, state, mine: true, body: name, photos: [{ placeEn: 'Shimultoli Union, Alopara Upazila' }], comments: 0 });
        for (const viewer of [null, { accountId: other }]) expect(await getPost(id, viewer, c.db), name).toBe(toOthers);
        // Left up by a member who has gone, it is nobody's own.
        await c.db`update app.post set account_id = null where post_id = ${id}`;
        for (const viewer of [null, { accountId: author }]) expect(await getPost(id, viewer, c.db), `${name}, no author`).toBe(toOthers);
      }
    });
  });

  it('is removed for everybody, its author too', async () => {
    await inCountry(async (c) => {
      const author = await seedMember({}, c.db);
      const id = await c.post('removed', work('C-101'), { by: author, state: 'removed', removedRule: 'person', removedNote: 'a note for the author' });
      for (const viewer of [null, { accountId: author }]) expect(await getPost(id, viewer, c.db)).toBe('removed');
    });
  });

  it('stays readable when its page is gone, with the title it kept', async () => {
    await inCountry(async (c) => {
      const pages = [work(goneRecordId()), place('U-999'), page('office', '999'), page('firm', '999')];
      for (const ref of pages) {
        const id = await c.post(`on ${ref.kind}`, ref, { titleBn: 'পুরোনো নাম', titleEn: 'The old name', body: 'still here' });
        expect(await getPost(id, null, c.db)).toMatchObject({ body: 'still here', page: { ...ref, titleBn: 'পুরোনো নাম', titleEn: 'The old name', gone: true } });
      }
    });
  });

  it('is not there for an id nobody has, and an id of another form is asked of nobody', async () => {
    await inCountry(async (c) => {
      expect(await getPost('A'.repeat(22), null, c.db)).toBeNull();
    });
    for (const id of ['', 'x', 'A'.repeat(21), 'A'.repeat(23), `${'A'.repeat(21)}'`, `${'A'.repeat(22)}\n`]) expect(await getPost(id, null, noDatabase), id).toBeNull();
  });
});

/* ───────────── "My page": a member's own ───────────── */

describe('what a member has posted and commented', () => {
  /** Told apart by their words; what has none any more by its state. */
  const words = (list: Awaited<ReturnType<typeof ownPosts>>) => list!.posts.map((o) => `${o.kind} ${o.state}${o.rule ? ` ${o.rule}` : ''}: ${o.kind === 'post' ? o.post.body : o.comment.body}`);

  it('is listed for them in every state, newest first, posts and comments together', async () => {
    await inCountry(async (c) => {
      const [me, other] = [await seedMember({}, c.db), await seedMember({}, c.db)];
      const at = (minute: number) => new Date(START + minute * 60_000);
      const photos = [{ placeId: 'UN-1' }];
      await c.post('open', work('T-101'), { by: me, body: 'খোলা', createdAt: at(1), photos });
      await c.post('waits', work('T-102'), { by: me, body: 'অপেক্ষায়', state: 'waiting', createdAt: at(2) });
      await c.post('hidden', place('UN-2'), { by: me, body: 'ঢাকা', state: 'hidden', createdAt: at(4), photos });
      await c.post('clock', place('UN-2'), { by: me, body: 'সময় পার', clockDueAt: new Date(Date.now() - 1000), createdAt: at(5) });
      await c.post('removed', page('firm', '21'), { by: me, body: 'গোপন কথা', state: 'removed', removedRule: 'private', createdAt: at(6), photos });
      await c.post('theirs', work('T-101'), { by: other, body: 'অন্যের', createdAt: at(3) });
      const on = (postId: string, minute: number, comment: object = {}) => seedComment({ postId, accountId: me, body: 'মন্তব্য', createdAt: at(minute), ...comment }, c.db);
      await on(c.id('theirs'), 7);
      await on(c.id('theirs'), 8, { state: 'hidden' });
      await on(c.id('theirs'), 9, { clockDueAt: new Date(Date.now() - 1000) });
      await on(c.id('theirs'), 10, { state: 'removed', removedRule: 'hate', body: 'গোপন মন্তব্য' });
      await on(c.id('hidden'), 11);
      await seedComment({ postId: c.id('open'), accountId: other, body: 'অন্যের মন্তব্য', createdAt: at(12) }, c.db);

      const list = await ownPosts(me, {}, c.db);
      expect(words(list)).toEqual([
        'comment public: মন্তব্য', // on a post that is hidden
        'comment removed hate: ',
        'comment hidden: মন্তব্য',
        'comment hidden: মন্তব্য',
        'comment public: মন্তব্য',
        'post removed private: ',
        'post hidden: সময় পার',
        'post hidden: ঢাকা',
        'post waiting: অপেক্ষায়',
        'post public: খোলা',
      ]);
      expect(list!.next).toBeNull();
      // Each with its page. A post that is not shown says nothing of itself to those who commented on it, its page neither.
      expect(list!.posts.map((o) => (o.kind === 'post' ? o.post.page.titleEn : (o.comment.page?.titleEn ?? null)))).toEqual([
        null, 'Road paving in Shimultoli', 'Road paving in Shimultoli', 'Road paving in Shimultoli', 'Road paving in Shimultoli',
        'M/S Shapla Traders', 'Bokultoli Union', 'Bokultoli Union', 'A bridge between two unions', 'Road paving in Shimultoli',
      ]);
      // What was removed is for the moderator alone now (C63): no word and no photo of it leaves the server.
      expect(list!.posts.map((o) => (o.kind === 'post' ? o.post.photos.length : 0))).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 0, 1]);
      expect(JSON.stringify(list)).not.toMatch(/গোপন/);
      for (const id of [me, other]) expect(JSON.stringify(list)).not.toContain(id);
      expect(list!.posts.every((o) => o.kind === 'comment' || o.post.mine)).toBe(true);

      expect(words(await ownPosts(other, {}, c.db))).toEqual(['comment public: অন্যের মন্তব্য', 'post public: অন্যের']);
      expect(await ownPosts(await seedMember({}, c.db), {}, c.db)).toEqual({ posts: [], next: null });
    });
  });

  it('stays when the record is gone, with the title it kept', async () => {
    await inCountry(async (c) => {
      const me = await seedMember({}, c.db);
      const [post] = [await c.post('gone', work(goneRecordId()), { by: me, titleBn: 'পুরান সেতু', titleEn: 'The old bridge' })];
      await seedComment({ postId: post, accountId: me }, c.db);
      const { posts } = (await ownPosts(me, {}, c.db))!;
      expect(posts.map((o) => (o.kind === 'post' ? o.post.page : o.comment.page))).toEqual(Array(2).fill(expect.objectContaining({ titleEn: 'The old bridge', gone: true })));
    });
  });

  it('comes 20 at a time and has no end: one’s own is always within reach', async () => {
    await inCountry(async (c) => {
      const me = await seedMember({}, c.db);
      const first = await c.post('first', work('T-101'), { by: me });
      // In pairs of one moment, a post and a comment: 243 things in all.
      await c.db`
        insert into app.post (post_id, account_id, page_kind, page_id, title_bn, title_en, body, created_at)
        select substr(md5(n::text) || md5(n::text || 'x'), 1, 22), ${me}, 'work', 'T-101', 'x', 'x', 'p' || n, ${new Date(START)}::timestamptz - make_interval(mins => n)
          from generate_series(1, 121) n`;
      await c.db`
        insert into app.post_comment (comment_id, post_id, account_id, body, created_at)
        select substr(md5(n::text || 'c') || md5(n::text || 'y'), 1, 22), ${first}, ${me}, 'c' || n, ${new Date(START)}::timestamptz - make_interval(mins => n)
          from generate_series(1, 121) n`;
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let request = 1; request <= 13; request++) {
        const list = await ownPosts(me, { cursor }, c.db);
        seen.push(...list!.posts.map((o) => o.id));
        if (request < 13) expect(list!.posts).toHaveLength(POSTS_PAGE);
        cursor = list!.next;
        if (!cursor) break;
      }
      expect(cursor, 'the 13th request is the last').toBeNull();
      expect([seen.length, new Set(seen).size]).toEqual([243, 243]);
    });
  });

  it('is nobody else’s to go on in', async () => {
    await inCountry(async (c) => {
      const [me, other] = [await seedMember({}, c.db), await seedMember({}, c.db)];
      for (const by of [me, other]) for (let i = 0; i <= POSTS_PAGE; i++) await seedPost({ accountId: by, page: work('T-101') }, c.db);
      const { next } = (await ownPosts(me, {}, c.db))!;
      expect(next).not.toContain(me);
      expect((await ownPosts(me, { cursor: next }, c.db))!.posts).toHaveLength(1);
      expect(await ownPosts(other, { cursor: next }, c.db)).toBeNull();
      expect(await ownPosts(me, { cursor: `${next}x` }, c.db)).toBeNull();
      expect(await ownPosts(me, { cursor: (await postsOfPage(work('T-101'), {}, c.db))!.next }, c.db)).toBeNull();
    });
  });

  it('is found by its ids too, and nothing of others by theirs', async () => {
    await inCountry(async (c) => {
      const [me, other] = [await seedMember({}, c.db), await seedMember({}, c.db)];
      const mine = await c.post('mine', work('T-101'), { by: me, state: 'hidden' });
      const theirs = await c.post('theirs', work('T-101'), { by: other });
      const said = await seedComment({ postId: theirs, accountId: me }, c.db);
      const saidByThem = await seedComment({ postId: theirs, accountId: other }, c.db);
      const found = await ownPosts(me, { only: [mine, theirs, said, saidByThem] }, c.db);
      expect(found!.posts.map((o) => o.id).sort()).toEqual([mine, said].sort());
      expect(await ownPosts(me, { only: [] }, c.db)).toEqual({ posts: [], next: null });
    });
  });
});
