// What is told when Postgres refuses a row (src/lib/db/quietly.ts), on the test database.

import { inspect } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { newIdentityId } from '../identity/token';
import type { Sql } from '.';
import { quietly } from './quietly';

const db = testSql() as unknown as Sql;
afterAll(async () => {
  await db.end({ timeout: 5 });
});

const verbosity = async (tx: Sql) => (await tx<{ v: string }[]>`select current_setting('log_error_verbosity') as v`)[0].v;
const told = (work: (tx: Sql) => Promise<unknown>) => quietly(work, db).then(() => 'nothing', (error: unknown) => inspect(error, { depth: 9, showHidden: true }));

describe('quietly', () => {
  it('is one transaction that gives back what its work gave, with the database’s log told to leave rows out', async () => {
    const before = await verbosity(db);
    expect(await quietly(async (tx) => ({ inside: await verbosity(tx) }), db)).toEqual({ inside: 'terse' });
    expect(await verbosity(db)).toBe(before);
  });

  it('says which rule refused the row, and nothing of the row', async () => {
    const id = newIdentityId();
    const refused = await told((tx) => tx`insert into app.post (post_id, page_kind, page_id, title_bn, title_en, body, state) values (${id}, 'place', 'U-166', 'ক', 'k', 'নিজের কথা', 'nowhere')`);
    expect(refused).toMatch(/23514 post post_state_check/);
    for (const theirs of ['নিজের কথা', id, 'nowhere', 'U-166']) expect(refused).not.toContain(theirs);
  });

  it('says nothing of a value the database cannot read', async () => {
    const refused = await told((tx) => tx.unsafe(`select '${'01'.repeat(6)}x'::bigint`));
    expect(refused).toMatch(/22P02/);
    expect(refused).not.toContain('0101');
  });

  it('hands on an error that is not the database’s as it is', async () => {
    const mine = new Error('no new post');
    await expect(quietly(() => Promise.reject(mine), db)).rejects.toBe(mine);
  });
});
