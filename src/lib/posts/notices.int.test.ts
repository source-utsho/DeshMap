// What a member is told of their posts and comments, and what they have not seen yet
// (docs/specs/network-3-posts, C27, C62). The test database holds `app` only, and so do these.

import type { TransactionSql } from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { newIdentityId } from '../identity/token';
import { addNotice, latestNotices, markSeen, noticesAbout, unseenCount } from './notices';
import { MAX_NOTICES } from './types';
import { seedMember } from './testing';
import { NOTICE_KINDS } from './types';

const db = testSql() as unknown as Sql;
afterAll(async () => {
  await db.end({ timeout: 5 });
});

/** Two members and all they are told, undone at the end. */
async function inside(body: (t: Sql, me: string, other: string) => Promise<void>): Promise<void> {
  await db.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await body(t, await seedMember({}, t), await seedMember({}, t));
    await tx.rollback();
  }).catch((error: unknown) => {
    if (error !== undefined) throw error;
  });
}
/** Everything told so far was told that many minutes ago: in one transaction now() stands still. */
const older = (t: Sql, minutes: number) => t`update app.member_notice set created_at = created_at - make_interval(mins => ${minutes})`;

describe('what a member is told', () => {
  it('is not seen until it is marked, for that member alone and that notice alone', async () => {
    await inside(async (t, me, other) => {
      expect(await unseenCount(me, t)).toBe(0);
      const [first, second] = [newIdentityId(), newIdentityId()];
      await addNotice(t, { accountId: me, kind: 'hidden', postId: first });
      await older(t, 5);
      await addNotice(t, { accountId: me, kind: 'removed', postId: second, rule: 'private', note: 'একটি ফোন নম্বর ছিল।' });
      expect([await unseenCount(me, t), await unseenCount(other, t)]).toEqual([2, 0]);

      const told = await latestNotices(me, t);
      expect(told.map(({ kind, about, aboutId, rule, note, fresh }) => ({ kind, about, aboutId, rule, note, fresh }))).toEqual([
        { kind: 'removed', about: 'post', aboutId: second, rule: 'private', note: 'একটি ফোন নম্বর ছিল।', fresh: true },
        { kind: 'hidden', about: 'post', aboutId: first, rule: null, note: null, fresh: true },
      ]);

      // Somebody else marks nothing of mine, and an id that is none of anybody's is no error.
      await markSeen(other, told.map((n) => n.id), t);
      await markSeen(me, ['999999999999'], t);
      expect(await unseenCount(me, t)).toBe(2);
      await markSeen(me, [told[1]!.id], t);
      expect(await unseenCount(me, t)).toBe(1);
      expect((await latestNotices(me, t)).map((n) => [n.kind, n.fresh])).toEqual([['removed', true], ['hidden', false]]);
    });
  });

  it('was seen when it was seen first', async () => {
    await inside(async (t, me) => {
      await addNotice(t, { accountId: me, kind: 'put_back', postId: newIdentityId() });
      const { id } = (await latestNotices(me, t))[0]!;
      await markSeen(me, [id], t);
      await t`update app.member_notice set seen_at = seen_at - interval '1 hour'`;
      const [{ seen_at: before }] = await t<{ seen_at: Date }[]>`select seen_at from app.member_notice where account_id = ${me}`;
      await markSeen(me, [id], t);
      expect(await t`select seen_at from app.member_notice where account_id = ${me}`).toEqual([{ seen_at: before }]);
    });
  });

  it('can be of every kind, about a post or a comment', async () => {
    await inside(async (t, me) => {
      const [{ list }] = await t<{ list: string }[]>`
        select pg_get_constraintdef(oid) as list from pg_constraint where conrelid = 'app.member_notice'::regclass and conname = 'member_notice_kind_check'`;
      expect([...list.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort(), 'the table knows the same kinds').toEqual([...NOTICE_KINDS].sort());
      const [postId, commentId] = [newIdentityId(), newIdentityId()];
      for (const kind of NOTICE_KINDS) {
        await addNotice(t, { accountId: me, kind, postId });
        await addNotice(t, { accountId: me, kind, postId, commentId });
      }
      expect(await unseenCount(me, t)).toBe(2 * NOTICE_KINDS.length);
      const about = async (id: string) => (await noticesAbout(me, [id], t)).map((n) => n.kind).sort();
      // What was told of a comment stands under the comment, not under its post too.
      expect(await about(postId)).toEqual([...NOTICE_KINDS].sort());
      expect(await about(commentId)).toEqual([...NOTICE_KINDS].sort());
      expect((await noticesAbout(me, [commentId], t)).every((n) => n.about === 'comment' && n.aboutId === commentId)).toBe(true);
    });
  });

  it('is read newest first, and never what others were told of the same post', async () => {
    await inside(async (t, me, other) => {
      const postId = newIdentityId();
      for (const kind of ['hidden', 'put_back', 'removal_asked'] as const) {
        await older(t, 1);
        await addNotice(t, { accountId: me, kind, postId });
      }
      await addNotice(t, { accountId: other, kind: 'report_decided', postId });
      expect((await noticesAbout(me, [postId], t)).map((n) => n.kind)).toEqual(['removal_asked', 'put_back', 'hidden']);
      expect(await noticesAbout(me, [], t)).toEqual([]);
    });
  });

  it('comes first while it is new, however much was told since', async () => {
    await inside(async (t, me) => {
      await addNotice(t, { accountId: me, kind: 'removed', postId: newIdentityId() });
      await older(t, 60);
      await t`insert into app.member_notice (account_id, kind, post_id, seen_at) select ${me}, 'put_back', ${newIdentityId()}, now() from generate_series(1, ${MAX_NOTICES + 5})`;
      const told = await latestNotices(me, t);
      expect(told).toHaveLength(MAX_NOTICES);
      expect(told[0]).toMatchObject({ kind: 'removed', fresh: true });
    });
  });

  it('is undone with the act it tells of, and tells nobody of a member who has left', async () => {
    await inside(async (t, me) => {
      const act = (t as unknown as TransactionSql).savepoint(async (inner) => {
        await addNotice(inner as unknown as Sql, { accountId: me, kind: 'hidden', postId: newIdentityId() });
        throw new Error('the act failed');
      });
      await expect(act).rejects.toThrow('the act failed');
      await addNotice(t, { accountId: null, kind: 'hidden', postId: newIdentityId() });
      expect(await t`select 1 from app.member_notice where account_id = ${me} or created_at = now()`).toHaveLength(0);
    });
  });
});
