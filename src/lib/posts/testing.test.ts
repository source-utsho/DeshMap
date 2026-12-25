import { describe, expect, it } from 'vitest';
import type { Sql } from '../db';
import { isRecordId } from '../ids/record';
import { cleanPosts, goneRecordId, refuseLive, seedComment, seedMember, seedPost } from './testing';

/** A client that says which database it is on and keeps what it was asked. */
function clientOn(name: string): { db: Sql; asked: string[] } {
  const asked: string[] = [];
  const db = ((text: TemplateStringsArray) => {
    asked.push(text.join('?'));
    return Promise.resolve([{ name }]);
  }) as unknown as Sql;
  return { db, asked };
}

describe('the test helpers', () => {
  it('refuse the live database before anything is written, and say what to do', async () => {
    const id = 'A'.repeat(22);
    for (const [name, run] of [
      ['seedMember', (db: Sql) => seedMember({}, db)],
      ['seedPost', (db: Sql) => seedPost({ accountId: null }, db)],
      ['seedComment', (db: Sql) => seedComment({ postId: id, accountId: null }, db)],
      ['cleanPosts', (db: Sql) => cleanPosts({ posts: [id] }, db)],
    ] as const) {
      const live = clientOn('deshmap');
      await expect(run(live.db), name).rejects.toThrow(/scripts\/x4-scratch-db\.sh/);
      expect(live.asked, name).toEqual(['select current_database() as name']);
    }
  });

  it('take any other database, asking its name once', async () => {
    for (const name of ['deshmap_net3', 'deshmap_test', 'deshmap2']) {
      const { db, asked } = clientOn(name);
      await refuseLive(db);
      await refuseLive(db);
      expect(asked, name).toHaveLength(1);
    }
  });

  it('make up a record id of the right form, a new one each time', () => {
    const ids = Array.from({ length: 50 }, goneRecordId);
    expect(new Set(ids).size).toBe(50);
    for (const id of ids) expect(isRecordId(id), id).toBe(true);
  });
});
