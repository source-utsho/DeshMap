// The daily counts of the rules page (C53) in the test database. The table is shared, so these tests
// count on days of their own, long past.

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { tally, TALLY_WORDS } from './tally';

const db = testSql() as unknown as Sql;
const DAYS = ['2001-03-01', '2001-03-02', '2001-03-03'];

const counted = async (day: string) =>
  Object.fromEntries((await db<{ what: string; n: number }[]>`select what, n from app.post_tally where day = ${day}`).map((r) => [r.what, r.n]));
const clean = () => db`delete from app.post_tally where day = any(${DAYS}::date[])`;

afterAll(async () => {
  await clean();
  await db.end({ timeout: 5 });
});

describe('tally', () => {
  it('counts one act a call, on the day it is in Dhaka', async () => {
    await clean();
    await tally(db, 'made', new Date('2001-03-01T17:59:59Z')); // 23:59:59 in Dhaka
    await tally(db, 'made', new Date('2001-03-01T18:00:00Z')); // midnight in Dhaka
    await tally(db, 'made', new Date('2001-03-02T09:00:00Z'));
    await tally(db, 'asks', new Date('2001-03-02T09:00:00Z'));
    expect(await counted('2001-03-01')).toEqual({ made: 1 });
    expect(await counted('2001-03-02')).toEqual({ made: 2, asks: 1 });
  });

  it('takes every word of TALLY_WORDS, and the table takes no other', async () => {
    for (const what of TALLY_WORDS) await tally(db, what, new Date('2001-03-03T06:00:00Z'));
    expect(await counted('2001-03-03')).toEqual(Object.fromEntries(TALLY_WORDS.map((w) => [w, 1])));
    await expect(db`insert into app.post_tally (day, what, n) values ('2001-03-03', 'liked', 1)`).rejects.toThrow(/post_tally_what_check/);
  });

  it('is undone with the act it counts', async () => {
    await clean();
    await expect(
      db.begin(async (tx) => {
        await tally(tx as unknown as Sql, 'removed', new Date('2001-03-01T06:00:00Z'));
        throw new Error('the act failed');
      }),
    ).rejects.toThrow('the act failed');
    expect(await counted('2001-03-01')).toEqual({});
  });
});
