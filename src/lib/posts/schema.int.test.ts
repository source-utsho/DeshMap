// The tables of migration 170 (docs/specs/network-3-posts/PLAN.md §3) in the test database: what
// they refuse, what goes with what, and that no photo file is left on the disk: a file name that
// leaves app.post_photo stands in app.photo_trash, whatever path took it away.

import { randomBytes } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { PHOTO_TAGS } from '../contrib/rules';
import { newStoredName } from '../contrib/storage';
import type { Sql } from '../db';
import { normaliseFollowId } from '../follow/types';
import { STAGE_KEYS } from '../i18n';
import { newIdentityId } from '../identity/token';
import { cleanPosts, goneRecordId, seedComment, seedMember, seedPost, type SeededPhoto } from './testing';
import { PAGE_KINDS, POST_STATES, type PageKind } from './types';

const db = testSql() as unknown as Sql;
const accounts: string[] = [];
const posts: string[] = [];

async function member(): Promise<string> {
  const id = await seedMember({}, db);
  accounts.push(id);
  return id;
}
async function post(options: Partial<Parameters<typeof seedPost>[0]> = {}) {
  const made = await seedPost({ accountId: null, ...options }, db);
  posts.push(made.postId);
  return made;
}
const count = async (q: Promise<{ n: number }[]>) => (await q)[0].n;

/** Which of these names wait to be destroyed. */
async function trash(...names: (string | null)[]): Promise<string[]> {
  const asked = names.filter((n): n is string => n !== null);
  return (await db<{ stored_name: string }[]>`select stored_name from app.photo_trash where stored_name = any(${asked})`).map((r) => r.stored_name).sort();
}

afterAll(async () => {
  await cleanPosts({ posts, accounts }, db);
  await db`delete from app.account where account_id = any(${accounts})`;
  await db.end({ timeout: 5 });
});

describe('ids', () => {
  it('of a post, a photo and a comment are 22 characters of base64url, never a number that can be walked', async () => {
    const { postId } = await post();
    for (const id of ['1', '123456', 'A'.repeat(21), 'A'.repeat(23), `${'A'.repeat(21)}=`, `${'A'.repeat(21)}/`]) {
      await expect(db`insert into app.post (post_id, page_kind, page_id, title_bn, title_en) values (${id}, 'place', 'U-166', 'ক', 'a')`, id).rejects.toThrow(/post_post_id_check/);
      await expect(db`insert into app.post_comment (comment_id, post_id, body) values (${id}, ${postId}, 'ক')`, id).rejects.toThrow(/post_comment_comment_id_check/);
      await expect(
        db`insert into app.post_photo (photo_id, stored_name, width, height, bytes, thumb_width, thumb_height, thumb_bytes) values (${id}, ${newStoredName()}, 1, 1, 1, 1, 1, 1)`,
        id,
      ).rejects.toThrow(/post_photo_photo_id_check/);
    }
  });

  it('of a page are checked by its kind, as the follow list reads them', async () => {
    // One of every source's record ids (src/lib/ids/record.ts), every tier of place, an office, a firm.
    const right: Record<PageKind, string[]> = {
      work: ['T-1048576', 'C-852809', 'P-7', 'L-0123456789ab', 'G-01234567-89ab-cdef-0123-456789abcdef', 'A-224402300', 'E-694031d835ce18e1c0555f60', 'WN-OP00012345', 'WC-1', 'B-2', 'BN-3', 'MC-694031d835ce18e1c0555f60-12', 'MN-isdb-44', 'ER-5', 'R-286', 'DL-476', 'AP-0123456789ab', goneRecordId()],
      place: ['BD', 'DIV-3', 'D-1', 'U-166', 'U-n-ruhea', 'UN-3483', 'CC-dhaka_north', 'PS-BD10040999'],
      office: ['3280778205441099'],
      firm: ['1024107'],
    };
    const wrong: Record<PageKind, string[]> = {
      work: ['', '1048576', 'U166', 't-1048576', 'T-', `T-${'1'.repeat(41)}`, 'T-1; drop'],
      place: ['', 'gazipur-kapasia', 'T-1', 'XX-1', '166', `U-${'1'.repeat(61)}`],
      office: ['', '0', '-1', '12a', 'U-166', '1'.repeat(17)],
      firm: ['', '0', 'C-1', '1.5'],
    };
    for (const kind of PAGE_KINDS) {
      for (const id of right[kind]) {
        expect(normaliseFollowId(kind, id), `${kind} ${id}`).toBe(id);
        await post({ page: { kind, id } });
      }
      for (const id of wrong[kind]) await expect(post({ page: { kind, id } }), `${kind} ${id}`).rejects.toThrow(/post_page_id/);
    }
    await expect(db`insert into app.post (post_id, page_kind, page_id, title_bn, title_en) values (${newIdentityId()}, 'person', '1', 'ক', 'a')`).rejects.toThrow(/post_page_kind_check/);
  });
});

describe('a post and a comment', () => {
  it('have the four states of types.ts and no other', async () => {
    const { postId } = await post();
    for (const state of POST_STATES) {
      await post({ state });
      await seedComment({ postId, accountId: null, state }, db);
    }
    await expect(db`update app.post set state = 'deleted' where post_id = ${postId}`).rejects.toThrow(/post_state_check/);
    await expect(db`update app.post_comment set state = 'deleted' where post_id = ${postId}`).rejects.toThrow(/post_comment_state_check/);
  });

  it('are removed with a rule and a time, and carry neither otherwise', async () => {
    const { postId } = await post();
    await seedComment({ postId, accountId: null }, db);
    for (const table of [db`app.post`, db`app.post_comment`]) {
      await expect(db`update ${table} set state = 'removed' where post_id = ${postId}`).rejects.toThrow(/_removed/);
      await expect(db`update ${table} set state = 'removed', removed_at = now() where post_id = ${postId}`).rejects.toThrow(/_removed/);
      await expect(db`update ${table} set removed_rule = 'x' where post_id = ${postId}`).rejects.toThrow(/_removed/);
      await db`update ${table} set state = 'removed', removed_at = now(), removed_rule = 'x' where post_id = ${postId}`;
      // Put back after a second look: the rule goes with the state.
      await db`update ${table} set state = 'public', removed_at = null, removed_rule = null where post_id = ${postId}`;
    }
  });

  it('keep the stage of the day for a work only, one of the glossary’s', async () => {
    for (const stageThen of STAGE_KEYS) await post({ stageThen, planStaleThen: stageThen === 'planned' });
    await expect(post({ page: { kind: 'place', id: 'U-166' }, stageThen: 'planned' })).rejects.toThrow(/post_stage_of_a_work/);
    await expect(post({ page: { kind: 'firm', id: '1' }, planStaleThen: true })).rejects.toThrow(/post_stage_of_a_work/);
    const { postId } = await post();
    await expect(db`update app.post set stage_then = 'late' where post_id = ${postId}`).rejects.toThrow(/post_stage_then_check/);
  });

  it('keep the page’s title, 1 to 300 letters in each language', async () => {
    for (const n of [1, 300]) await post({ titleBn: 'ক'.repeat(n), titleEn: 'a'.repeat(n) });
    for (const n of [0, 301]) {
      await expect(post({ titleBn: 'ক'.repeat(n) }), `${n} letters`).rejects.toThrow(/post_title_bn_check/);
      await expect(post({ titleEn: 'a'.repeat(n) }), `${n} letters`).rejects.toThrow(/post_title_en_check/);
    }
  });

  it('hold the longest words allowed, 4 code points a letter, and no more', async () => {
    const { postId } = await post({ body: 'ক'.repeat(2_000) });
    await expect(post({ body: 'ক'.repeat(2_001) })).rejects.toThrow(/post_body_check/);
    await seedComment({ postId, accountId: null, body: 'ক'.repeat(1_200) }, db);
    await expect(seedComment({ postId, accountId: null, body: 'ক'.repeat(1_201) }, db)).rejects.toThrow(/post_comment_body_check/);
    await expect(seedComment({ postId, accountId: null, body: '' }, db)).rejects.toThrow(/post_comment_body_check/);
  });

  it('are counted never below nothing', async () => {
    const { postId } = await post();
    await expect(db`update app.post set like_count = like_count - 1 where post_id = ${postId}`).rejects.toThrow(/post_like_count_check/);
    await expect(db`update app.post set photo_count = 5 where post_id = ${postId}`).rejects.toThrow(/post_photo_count_check/);
  });

  it('keep their time to the millisecond, so a list can start again exactly after one', async () => {
    const { postId } = await post();
    await seedComment({ postId, accountId: null }, db);
    const rows = await db<{ created_at: Date; same: boolean }[]>`
      select created_at, date_trunc('milliseconds', created_at) = created_at as same from app.post where post_id = ${postId}
      union all select created_at, date_trunc('milliseconds', created_at) = created_at from app.post_comment where post_id = ${postId}`;
    expect(rows.map((r) => r.same)).toEqual([true, true]);
    const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.post where post_id = ${postId} and created_at = ${rows[0].created_at}`;
    expect(n).toBe(1);
  });
});

describe('the key of a try (C6: a retry posts once)', () => {
  const key = () => randomBytes(16).toString('base64url');
  const insertPost = (accountId: string | null, clientKey: string | null) => {
    const id = newIdentityId();
    posts.push(id);
    return db`insert into app.post (post_id, account_id, client_key, page_kind, page_id, title_bn, title_en) values (${id}, ${accountId}, ${clientKey}, 'place', 'U-166', 'ক', 'a') on conflict (account_id, client_key) do nothing returning post_id`;
  };
  const insertComment = (postId: string, accountId: string | null, clientKey: string | null) =>
    db`insert into app.post_comment (comment_id, post_id, account_id, client_key, body) values (${newIdentityId()}, ${postId}, ${accountId}, ${clientKey}, 'ক') on conflict (account_id, client_key) do nothing returning comment_id`;

  it('is taken once from one member; another member, and a post without one, are free', async () => {
    const [a, b] = [await member(), await member()];
    const { postId } = await post();
    const k = key();
    expect(await insertPost(a, k)).toHaveLength(1);
    expect(await insertPost(a, k)).toHaveLength(0);
    expect(await insertPost(b, k)).toHaveLength(1);
    expect(await insertPost(a, null)).toHaveLength(1);
    expect(await insertPost(a, null)).toHaveLength(1);
    expect(await insertComment(postId, a, k)).toHaveLength(1);
    expect(await insertComment(postId, a, k)).toHaveLength(0);
    expect(await insertComment(postId, b, k)).toHaveLength(1);
    // Both members leave and their posts stay: two rows without a member may hold the same key.
    await db`delete from app.account where account_id = any(${[a, b]})`;
    expect(await count(db`select count(*)::int as n from app.post where client_key = ${k} and account_id is null`)).toBe(2);
  });

  it('is 22 characters of base64url', async () => {
    const a = await member();
    for (const wrong of ['', '1', 'A'.repeat(21), 'A'.repeat(23), `${'A'.repeat(21)}+`]) await expect(insertPost(a, wrong), wrong).rejects.toThrow(/post_client_key_check/);
  });
});

describe('files follow rows', () => {
  const names = (photos: SeededPhoto[]) => photos.flatMap((p) => (p.clearName ? [p.storedName, p.clearName] : [p.storedName])).sort();

  it('a deleted post leaves every file of its photos in the trash, the clear copy too', async () => {
    const { postId, photos } = await post({ photos: [{ clear: true }, {}] });
    expect(names(photos)).toHaveLength(3);
    expect(await trash(...names(photos))).toEqual([]);
    await db`delete from app.post where post_id = ${postId}`;
    expect(await count(db`select count(*)::int as n from app.post_photo where post_id = ${postId}`)).toBe(0);
    expect(await trash(...names(photos))).toEqual(names(photos));
  });

  it('so does a photo deleted alone, and one whose deletion is undone leaves nothing', async () => {
    const { photos } = await post({ photos: [{}, {}] });
    await db.begin(async (tx) => {
      await tx`delete from app.post_photo where photo_id = ${photos[0].photoId}`;
      await tx`savepoint before_second`;
      await tx`delete from app.post_photo where photo_id = ${photos[1].photoId}`;
      await tx`rollback to savepoint before_second`;
    });
    expect(await trash(photos[0].storedName, photos[1].storedName)).toEqual([photos[0].storedName]);
  });

  it('a blur: the file that no row names any more goes, one that a row still names stays', async () => {
    const { photos } = await post({ photos: [{}] });
    const [{ photoId, storedName: first }] = photos;
    const [second, third] = [newStoredName(), newStoredName()];
    // The member’s own blur: a new file in place of the old one, which is destroyed at once (C17).
    await db`update app.post_photo set stored_name = ${second} where photo_id = ${photoId}`;
    expect(await trash(first, second)).toEqual([first]);
    // A blur somebody asked for: the clear file is kept beside the blurred one (C48).
    await db`update app.post_photo set stored_name = ${third}, clear_name = ${second} where photo_id = ${photoId}`;
    expect(await trash(second, third)).toEqual([]);
    // Put back: the clear file stands again and the blurred one goes.
    await db`update app.post_photo set stored_name = clear_name, clear_name = null where photo_id = ${photoId}`;
    expect(await trash(second, third)).toEqual([third]);
    // Asked again and confirmed: the clear file goes.
    const fourth = newStoredName();
    await db`update app.post_photo set stored_name = ${fourth}, clear_name = ${second} where photo_id = ${photoId}`;
    await db`update app.post_photo set clear_name = null where photo_id = ${photoId}`;
    expect(await trash(second, fourth)).toEqual([second]);
    // Moved in two updates of one transaction, the clear file is not taken for one nobody names.
    const fifth = newStoredName();
    await db.begin(async (tx) => {
      await tx`update app.post_photo set stored_name = ${fifth} where photo_id = ${photoId}`;
      await tx`update app.post_photo set clear_name = ${fourth} where photo_id = ${photoId}`;
    });
    expect(await trash(fourth, fifth)).toEqual([]);
    await db`update app.post_photo set stored_name = ${fourth}, clear_name = null where photo_id = ${photoId}`;
    expect(await trash(fourth, fifth)).toEqual([fifth]);
    // A change of anything else touches no file.
    await db`update app.post_photo set at_site = true, spot = null where photo_id = ${photoId}`;
    expect(await trash(fourth)).toEqual([]);
    await db`delete from app.photo_trash where stored_name = any(${[first, second, third, fourth, fifth]})`;
  });

  it('a photo is in its post by a number, with the time it was taken and a place no wider than an upazila', async () => {
    const { postId, photos } = await post({ photos: [{}] });
    const { photoId } = photos[0];
    await expect(db`update app.post_photo set post_id = null where photo_id = ${photoId}`).rejects.toThrow(/post_photo_in_a_post/);
    await expect(db`update app.post_photo set seq = 5 where photo_id = ${photoId}`).rejects.toThrow(/post_photo_seq_check/);
    await expect(db`update app.post_photo set taken_at = null where photo_id = ${photoId}`).rejects.toThrow(/post_photo_taken/);
    await expect(db`update app.post_photo set spot = ${Buffer.from('23.7,90.4')} where photo_id = ${photoId}`).rejects.toThrow(/post_photo_spot_check/);
    for (const placeId of ['UN-3483', 'PS-BD10040999', 'U-166', 'CC-dhaka_north']) await db`update app.post_photo set place_id = ${placeId} where photo_id = ${photoId}`;
    for (const placeId of ['D-1', 'DIV-3', 'BD', '166']) await expect(db`update app.post_photo set place_id = ${placeId} where photo_id = ${photoId}`, placeId).rejects.toThrow(/post_photo_place_id_check/);
    await expect(db`update app.post_photo set clear_name = stored_name where photo_id = ${photoId}`).rejects.toThrow(/post_photo_two_files/);
    // Two photos cannot stand in one place of a post.
    await expect(
      db`insert into app.post_photo (photo_id, post_id, seq, taken_at, stored_name, width, height, bytes, thumb_width, thumb_height, thumb_bytes) values (${newIdentityId()}, ${postId}, 1, now(), ${newStoredName()}, 1, 1, 1, 1, 1, 1)`,
    ).rejects.toThrow(/post_photo_post_id_seq_key/);
  });
});

describe('a photo', () => {
  it('has files of its own: no two photos name one, clear or blurred', async () => {
    const { photos } = await post({ photos: [{ clear: true }, { clear: true }] });
    const [first, second] = photos;
    await expect(db`update app.post_photo set stored_name = ${first.storedName} where photo_id = ${second.photoId}`).rejects.toThrow(/post_photo_stored_name_key/);
    await expect(db`update app.post_photo set clear_name = ${first.clearName} where photo_id = ${second.photoId}`).rejects.toThrow(/post_photo_clear_name_key/);
  });

  it('has one of the three tags, or none', async () => {
    const { photos } = await post({ photos: [...PHOTO_TAGS.map((tag) => ({ tag })), {}] });
    expect(photos).toHaveLength(4);
    await expect(db`update app.post_photo set tag = 'later' where photo_id = ${photos[0].photoId}`).rejects.toThrow(/post_photo_tag_check/);
  });
});

describe('what goes with a post', () => {
  it('its comments, photos and likes; the notices about it stay with the members they were sent to', async () => {
    const [author, reader] = [await member(), await member()];
    const { postId } = await post({ accountId: author, photos: [{}] });
    const commentId = await seedComment({ postId, accountId: reader }, db);
    await db`insert into app.post_like (post_id, account_id) values (${postId}, ${reader})`;
    await expect(db`insert into app.post_like (post_id, account_id) values (${postId}, ${reader})`).rejects.toThrow(/post_like_pkey/);
    await db`insert into app.member_notice (account_id, kind, post_id, comment_id) values (${reader}, 'hidden', ${postId}, ${commentId})`;

    await db`delete from app.post where post_id = ${postId}`;
    for (const table of [db`app.post_comment`, db`app.post_photo`, db`app.post_like`]) expect(await count(db`select count(*)::int as n from ${table} where post_id = ${postId}`)).toBe(0);
    expect(await count(db`select count(*)::int as n from app.member_notice where account_id = ${reader} and post_id = ${postId}`)).toBe(1);
  });
});

describe('a notice', () => {
  it('has a kind of PLAN §3, and says which post or comment it is about', async () => {
    const account = await member();
    const id = newIdentityId();
    for (const kind of ['hidden', 'removed', 'blurred', 'removal_asked', 'put_back', 'report_decided', 'let_through', 'refused']) {
      await db`insert into app.member_notice (account_id, kind, post_id, rule, note) values (${account}, ${kind}, ${id}, 'x', 'কথা')`;
    }
    await expect(db`insert into app.member_notice (account_id, kind, post_id) values (${account}, 'liked', ${id})`).rejects.toThrow(/member_notice_kind_check/);
    await expect(db`insert into app.member_notice (account_id, kind) values (${account}, 'hidden')`).rejects.toThrow(/member_notice_about/);
    await expect(db`insert into app.member_notice (account_id, kind, post_id, note) values (${account}, 'hidden', ${id}, ${'ক'.repeat(501)})`).rejects.toThrow(/member_notice_note_check/);
  });
});
