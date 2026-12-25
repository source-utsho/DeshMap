// Which posts a reach and a list of followed pages hold (docs/specs/network-3-posts, C24, C30, C36).
// The test database has no `pub`, so each test makes a small country of its own, with invented places
// and works, in a transaction that is rolled back. How the posts go among the record's events is in
// ./now-with-posts.int.test.ts.

import { afterAll, describe, expect, it } from 'vitest';
import type { Fragment } from 'postgres';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import type { PageKind, PageRef } from '../posts/types';
import { goneRecordId, seedMember, seedPost, type SeedPost } from '../posts/testing';
import { postsOfFollows, postsOfReach, type FoundPost, type PostsPart } from './now-posts';
import { followingWhere, type FollowTarget } from './now-scope';

const db = testSql() as unknown as Sql;
afterAll(async () => {
  await db.end({ timeout: 5 });
});

/** Only the columns that are read, named and typed as etl/build makes them. */
const PUB = `
  create schema pub;
  create table pub.place (place_id text primary key, tier text not null, parent_id text, district_id text, division_id text,
                          status text not null default 'current', successor_id text);
  create table pub.office (office_id bigint primary key);
  create table pub.firm (firm_id bigint primary key);
  create table pub.work (work_id bigint primary key, office_id bigint, firm_id bigint, union_id text, upazila_id text, district_id text);
  create table pub.record (record_id text primary key, work_id bigint not null);
  create table pub.work_place (work_id bigint not null, seq smallint not null, union_id text, upazila_id text, district_id text, primary key (work_id, seq));

  insert into pub.place values
    ('BD', 'national', null, null, null),
    ('DIV-1', 'division', 'BD', null, 'DIV-1'),
    ('DIV-2', 'division', 'BD', null, 'DIV-2'),
    ('D-1', 'district', 'DIV-1', 'D-1', 'DIV-1'),
    ('D-2', 'district', 'DIV-1', 'D-2', 'DIV-1'),
    ('U-1', 'upazila', 'D-1', 'D-1', 'DIV-1'),
    ('U-2', 'upazila', 'D-1', 'D-1', 'DIV-1'),
    ('UN-1', 'union', 'U-1', 'D-1', 'DIV-1'),
    ('UN-2', 'union', 'U-1', 'D-1', 'DIV-1'),
    ('PS-1', 'pourashava', 'U-1', 'D-1', 'DIV-1'),
    ('CC-1', 'city_corporation', 'D-1', 'D-1', 'DIV-1');
  -- A union that became the pourashava.
  insert into pub.place values ('UN-9', 'union', 'U-1', 'D-1', 'DIV-1', 'converted', 'PS-1');
  -- An office and a firm of one number are two pages.
  insert into pub.office values (11), (12), (21);
  insert into pub.firm values (21), (22);
  insert into pub.work values
    (1, 11, 21, 'UN-1', 'U-1', 'D-1'),
    (2, 11, null, null, 'U-1', 'D-1'),
    (3, 12, null, null, null, null),
    (4, 12, 22, null, null, 'D-2');
  insert into pub.record values ('P-101', 1), ('T-101', 1), ('C-101', 1), ('T-102', 2), ('P-103', 3), ('T-104', 4);
  -- The second work is in two unions.
  insert into pub.work_place values (1, 1, 'UN-1', 'U-1', 'D-1'), (2, 1, 'UN-1', 'U-1', 'D-1'), (2, 2, 'UN-2', 'U-1', 'D-1'), (4, 1, null, null, 'D-2');
`;

const TIERS: Record<string, string> = { BD: 'national', DIV: 'division', D: 'district', U: 'upazila', UN: 'union', PS: 'pourashava', CC: 'city_corporation' };
const page = (kind: PageKind, id: string): PageRef => ({ kind, id });

type Options = Omit<SeedPost, 'accountId' | 'page'> & { by?: string | null };

interface Country {
  db: Sql;
  /** A post by a name of its own, a minute newer than the one before it. */
  post(name: string, on: PageRef, options?: Options): Promise<string>;
  id(name: string): string;
  names(found: FoundPost[]): string[];
  /** The names of the posts of a reach, in its order. */
  reach(placeId: string, part?: Partial<PostsPart>): Promise<string[]>;
  /** The names of the posts of what is followed, in its order. */
  follows(...follows: [kind: string, id: string][]): Promise<string[]>;
}

/** The posts of a test are made in these days, and read in them unless it says otherwise. */
const DAYS: PostsPart = { from: '2026-11-22', to: '2026-12-21', after: null, take: 51 };
const START = Date.UTC(2026, 11, 1, 6);

async function inCountry(body: (c: Country) => Promise<void>): Promise<void> {
  await db.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await t.unsafe(PUB);
    const made: Record<string, string> = {};
    const names = (found: FoundPost[]) => found.map((p) => Object.keys(made).find((name) => made[name] === p.id) ?? `? ${p.id}`);
    await body({
      db: t,
      async post(name, on, { by = null, ...options } = {}) {
        const createdAt = new Date(START + Object.keys(made).length * 60_000);
        return (made[name] = (await seedPost({ accountId: by, page: on, createdAt, ...options }, t)).postId);
      },
      id: (name) => made[name]!,
      names,
      reach: async (placeId, part) => names(await postsOfReach({ placeId, tier: TIERS[placeId.split('-')[0]!]! }, { ...DAYS, ...part }, t)),
      follows: async (...follows) => names(await postsOfFollows(await followingWhere(follows.map(([kind, id]): FollowTarget => ({ kind, id })), t), DAYS, t)),
    });
    await tx.rollback();
  });
}

/** One post on every kind of page, oldest first; the name says where it was posted. */
async function onePerPage({ post }: Country): Promise<void> {
  await post('work 1', page('work', 'C-101'));
  await post('work 2', page('work', 'T-102'));
  await post('work 3', page('work', 'P-103'));
  await post('work 4', page('work', 'T-104'));
  for (const id of ['BD', 'DIV-1', 'D-1', 'D-2', 'U-1', 'UN-1', 'UN-2', 'PS-1', 'CC-1']) await post(id, page('place', id));
  await post('old union', page('place', 'UN-9'));
  await post('office 11', page('office', '11'));
  await post('office 21', page('office', '21'));
  await post('firm 21', page('firm', '21'));
}

describe('the posts of a reach', () => {
  it('a work’s post is where the work is, a place’s on it and above it, an office’s and a firm’s in the country', async () => {
    await inCountry(async (c) => {
      await onePerPage(c);
      expect(await c.reach('UN-1')).toEqual(['UN-1', 'work 2', 'work 1']);
      expect(await c.reach('UN-2')).toEqual(['UN-2', 'work 2']);
      expect(await c.reach('PS-1')).toEqual(['old union', 'PS-1']);
      expect(await c.reach('CC-1')).toEqual(['CC-1']);
      expect(await c.reach('U-1')).toEqual(['old union', 'PS-1', 'UN-2', 'UN-1', 'U-1', 'work 2', 'work 1']);
      expect(await c.reach('U-2')).toEqual([]);
      expect(await c.reach('D-1')).toEqual(['old union', 'CC-1', 'PS-1', 'UN-2', 'UN-1', 'U-1', 'D-1', 'work 2', 'work 1']);
      expect(await c.reach('D-2')).toEqual(['D-2', 'work 4']);
      expect(await c.reach('DIV-1')).toEqual(['old union', 'CC-1', 'PS-1', 'UN-2', 'UN-1', 'U-1', 'D-2', 'D-1', 'DIV-1', 'work 4', 'work 2', 'work 1']);
      expect(await c.reach('DIV-2')).toEqual([]);
      expect(await c.reach('BD')).toEqual([
        ...['firm 21', 'office 21', 'office 11', 'old union', 'CC-1', 'PS-1', 'UN-2', 'UN-1', 'U-1', 'D-2', 'D-1', 'DIV-1', 'BD'],
        ...['work 4', 'work 3', 'work 2', 'work 1'],
      ]);
    });
  });

  it('a work’s post names it by any of its records; one whose page is gone is nowhere', async () => {
    await inCountry(async (c) => {
      await c.post('as a plan', page('work', 'P-101'));
      await c.post('gone work', page('work', goneRecordId()));
      await c.post('gone place', page('place', 'UN-404'));
      await c.post('gone office', page('office', '404'));
      await c.post('gone firm', page('firm', '404'));
      expect(await c.reach('UN-1')).toEqual(['as a plan']);
      expect(await c.reach('BD')).toEqual(['as a plan']);
      expect(await c.follows(['place', 'UN-404'], ['office', '404'], ['firm', '404'])).toEqual([]);
    });
  });

  it('a post that is hidden, waits, is removed or out of time is gone at the next look, its author’s too', async () => {
    await inCountry(async (c) => {
      const by = await seedMember({}, c.db);
      for (const name of ['stays', 'hidden', 'waiting', 'removed', 'out of time']) await c.post(name, page('work', 'T-102'), { by });
      expect(await c.reach('U-1')).toHaveLength(5);
      await c.db`update app.post set state = 'hidden' where post_id = ${c.id('hidden')}`;
      await c.db`update app.post set state = 'waiting' where post_id = ${c.id('waiting')}`;
      await c.db`update app.post set state = 'removed', removed_at = now(), removed_rule = 'test' where post_id = ${c.id('removed')}`;
      await c.db`update app.post set clock_due_at = now() where post_id = ${c.id('out of time')}`;
      for (const id of ['UN-1', 'U-1', 'BD']) expect(await c.reach(id), id).toEqual(['stays']);
      expect(await c.follows(['work', 'T-102'])).toEqual(['stays']);
    });
  });

  it('the days are Dhaka’s, both ends in', async () => {
    await inCountry(async (c) => {
      const at = (iso: string) => ({ createdAt: new Date(iso) });
      await c.post('the last moment before', page('place', 'U-1'), at('2026-12-09T17:59:59.999Z'));
      await c.post('the first moment', page('place', 'U-1'), at('2026-12-09T18:00:00Z'));
      await c.post('the last moment', page('place', 'U-1'), at('2026-12-11T17:59:59.999Z'));
      await c.post('the first moment after', page('place', 'U-1'), at('2026-12-11T18:00:00Z'));
      const found = await postsOfReach({ placeId: 'U-1', tier: 'upazila' }, { ...DAYS, from: '2026-12-10', to: '2026-12-11' }, c.db);
      expect(c.names(found)).toEqual(['the last moment', 'the first moment']);
      expect(found.map((p) => p.date)).toEqual(['2026-12-11', '2026-12-10']);
      expect(await c.reach('U-1', { from: '2026-12-10', to: '2026-12-09' }), 'no day at all').toEqual([]);
    });
  });

  it('newest first, and on from the last one shown: six of one moment, and a like changes nothing', async () => {
    await inCountry(async (c) => {
      // Without the index, which has this order by itself and would hide that the query forgot to ask for it.
      for (const way of ['indexscan', 'indexonlyscan', 'bitmapscan']) await c.db.unsafe(`set local enable_${way} = off`);
      const together = { createdAt: new Date('2026-12-05T06:00:00.123Z') };
      await c.post('older, liked', page('work', 'T-102'), { likeCount: 900 });
      // Six, by their ids: with two, a list without this order would come out right every second time.
      const six = ['1', '2', '3', '4', '5', '6'];
      for (const [i, name] of six.entries()) await c.post(name, i % 2 ? page('work', 'C-101') : page('place', 'UN-1'), together);
      const byId = c.names(await c.db<FoundPost[]>`select post_id as id from app.post where created_at = ${together.createdAt} order by post_id desc`);
      await c.post('newest', page('place', 'U-1'), { createdAt: new Date('2026-12-05T06:00:00.124Z') });
      const all = await c.reach('U-1');
      expect(all).toEqual(['newest', ...byId, 'older, liked']);

      const walked: string[] = [];
      let after: PostsPart['after'] = null;
      for (let i = 0; i < 8; i++) {
        const [found, ...more] = await postsOfReach({ placeId: 'U-1', tier: 'upazila' }, { ...DAYS, after, take: 1 }, c.db);
        expect(more).toEqual([]);
        walked.push(...c.names([found!]));
        after = { at: found!.at, id: found!.id };
      }
      expect(walked).toEqual(all);
      expect(await c.reach('U-1', { after })).toEqual([]);
    });
  });

  it('says what the "You follow" mark needs, and nothing of who wrote it', async () => {
    await inCountry(async (c) => {
      const by = await seedMember({}, c.db);
      for (const [name, on] of Object.entries({
        work: page('work', 'P-101'),
        'work without a place': page('work', 'P-103'),
        union: page('place', 'UN-1'),
        'old union': page('place', 'UN-9'),
        district: page('place', 'D-2'),
        office: page('office', '21'),
        firm: page('firm', '21'),
      }))
        await c.post(name, on, { by });
      const found = await postsOfReach({ placeId: 'BD', tier: 'national' }, DAYS, c.db);
      const of = Object.fromEntries(found.map((p) => [c.names([p])[0]!, { officeId: p.officeId, firmId: p.firmId, placeIds: p.placeIds }]));
      expect(of).toEqual({
        work: { officeId: '11', firmId: '21', placeIds: ['UN-1', 'U-1', 'D-1'] },
        'work without a place': { officeId: '12', firmId: null, placeIds: [] },
        union: { officeId: null, firmId: null, placeIds: ['UN-1', 'U-1', 'D-1', 'DIV-1'] },
        // Its own old id too: who followed that page has its posts in "Following".
        'old union': { officeId: null, firmId: null, placeIds: ['UN-9', 'PS-1', 'U-1', 'D-1', 'DIV-1'] },
        district: { officeId: null, firmId: null, placeIds: ['D-2', 'DIV-1'] },
        office: { officeId: '21', firmId: null, placeIds: [] },
        firm: { officeId: null, firmId: '21', placeIds: [] },
      });
      expect(JSON.stringify(found)).not.toContain(by);
    });
  });
});

describe('the posts of what a person follows', () => {
  it('those on a followed page, on the works of one, and in a followed place', async () => {
    await inCountry(async (c) => {
      await onePerPage(c);
      expect(await c.follows(['work', 'T-101']), 'a work, by another of its records').toEqual(['work 1']);
      expect(await c.follows(['office', '11'])).toEqual(['office 11', 'work 2', 'work 1']);
      expect(await c.follows(['firm', '21']), 'not the office of that number').toEqual(['firm 21', 'work 1']);
      expect(await c.follows(['office', '21']), 'nor the firm').toEqual(['office 21']);
      expect(await c.follows(['place', 'UN-2'])).toEqual(['UN-2', 'work 2']);
      expect(await c.follows(['place', 'UN-9']), 'a page followed before another took its place').toEqual(['old union']);
      expect(await c.follows(['place', 'D-2'])).toEqual(['D-2', 'work 4']);
      expect(await c.follows(['place', 'DIV-1'])).toEqual(await c.reach('DIV-1'));
      expect(await c.follows(['place', 'U-1'], ['place', 'UN-1'], ['work', 'C-101'], ['firm', '22']), 'each once').toEqual([
        ...['old union', 'PS-1', 'UN-2', 'UN-1', 'U-1'],
        ...['work 4', 'work 2', 'work 1'],
      ]);
      expect(await c.follows(['place', 'BD'], ['firm', '21']), 'the whole country').toEqual(await c.reach('BD'));
      expect(await c.follows()).toEqual([]);
      expect(await c.follows(['place', 'nowhere'], ['work', 'no record'], ['office', 'x'], ['friend', '11'])).toEqual([]);
    });
  });

  it('asks of a work what the events ask of all: the two conditions hold the same works', async () => {
    await inCountry(async (c) => {
      const one: [string, string][] = [
        ...['T-101', 'P-103'].map((id): [string, string] => ['work', id]),
        ...[...['11', '12', '21'].map((id) => ['office', id]), ...['21', '22'].map((id) => ['firm', id])].map(([kind, id]): [string, string] => [kind!, id!]),
        ...['UN-1', 'UN-2', 'PS-1', 'U-1', 'U-2', 'CC-1', 'D-1', 'D-2', 'DIV-1', 'DIV-2', 'BD'].map((id): [string, string] => ['place', id]),
      ];
      const lists = [...one.map((f) => [f]), one.slice(0, 3), [one[1]!, one[5]!, one[8]!], one.slice(2, 14)];
      const works = async (where: Fragment) => (await c.db<{ id: string }[]>`select w.work_id::text as id from pub.work w where ${where} order by 1`).map((w) => w.id);
      const found = new Set<string>();
      for (const list of lists) {
        const scope = (await followingWhere(list.map(([kind, id]) => ({ kind, id })), c.db))!;
        const all = await works(scope.where);
        expect(await works(scope.covers), JSON.stringify(list)).toEqual(all);
        found.add(all.join());
      }
      expect(found.size, 'lists that differ').toBeGreaterThan(6);
    });
  });
});
