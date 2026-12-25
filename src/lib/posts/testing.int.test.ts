// What cleanPosts() of ./testing.ts takes away and what it leaves, in the test database: all of what a
// test made, whatever the test has done to it since, and nothing of another member's. Other sessions
// use the same databases, so both halves count.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { testSql } from '../../test/db';
import { newStoredName, readPhotoFile, writePhotoFiles } from '../contrib/storage';
import type { Sql } from '../db';
import { cleanPosts, seedComment, seedMember, seedPost } from './testing';

const db = testSql() as unknown as Sql;
const accounts: string[] = [];
let dir: string;

async function member(): Promise<string> {
  const id = await seedMember({}, db);
  accounts.push(id);
  return id;
}

/** A post with a row in every table: a blurred photo and its clear copy, on the disk too; a comment and a like of `reader`; and what both were told. */
async function scene(author: string, reader: string) {
  const { postId, photos } = await seedPost({ accountId: author, photos: [{ clear: true }] }, db);
  const files = photos.flatMap((p) => [p.storedName, p.clearName!]);
  for (const name of files) await writePhotoFiles(name, Buffer.from('full'), Buffer.from('thumb'));
  const commentId = await seedComment({ postId, accountId: reader }, db);
  await db`insert into app.post_like (post_id, account_id) values (${postId}, ${reader})`;
  await db`insert into app.member_notice (account_id, kind, post_id, comment_id) values (${author}, 'hidden', ${postId}, null), (${reader}, 'report_decided', ${postId}, ${commentId})`;
  return { author, postId, files };
}
const WHOLE = { posts: 1, photos: 1, comments: 1, likes: 1, notices: 2, trash: 0, files: 4 };
const NOTHING = { posts: 0, photos: 0, comments: 0, likes: 0, notices: 0, trash: 0, files: 0 };

/** How much of it is left. */
async function left({ postId, files }: { postId: string; files: string[] }) {
  const [rows] = await db<Omit<typeof WHOLE, 'files'>[]>`
    select (select count(*)::int from app.post where post_id = ${postId}) as posts,
           (select count(*)::int from app.post_photo where post_id = ${postId}) as photos,
           (select count(*)::int from app.post_comment where post_id = ${postId}) as comments,
           (select count(*)::int from app.post_like where post_id = ${postId}) as likes,
           (select count(*)::int from app.member_notice where post_id = ${postId}) as notices,
           (select count(*)::int from app.photo_trash where stored_name = any(${files})) as trash`;
  const onDisk = await Promise.all(files.flatMap((name) => [readPhotoFile(name, 'full'), readPhotoFile(name, 'thumb')]));
  return { ...rows, files: onDisk.filter(Boolean).length };
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'deshmap-posts-'));
  vi.stubEnv('DESHMAP_DATA_DIR', dir);
});

afterAll(async () => {
  await cleanPosts({ accounts }, db);
  await db`delete from app.account where account_id = any(${accounts})`;
  await db.end({ timeout: 5 });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe('cleanPosts', () => {
  it.each([
    ['as it was made', async () => {}],
    ['that the test has deleted itself', (postId: string) => db`delete from app.post where post_id = ${postId}`],
    ['whose photo it has given another file', (postId: string) => db`update app.post_photo set stored_name = ${newStoredName()}, clear_name = null where post_id = ${postId}`],
  ])('takes a post %s, its files and what others were told of it: by its id, and by its author', async (_name, happen) => {
    for (const by of ['its id', 'its author']) {
      const post = await scene(await member(), await member());
      expect(await left(post)).toEqual(WHOLE);
      await happen(post.postId);
      await cleanPosts(by === 'its id' ? { posts: [post.postId] } : { accounts: [post.author] }, db);
      expect(await left(post), by).toEqual(NOTHING);
    }
  });

  it('leaves another member’s post, photo, comment, like and notice alone', async () => {
    const [mine, other] = [await member(), await member()];
    const theirs = await scene(other, other);
    await cleanPosts({}, db);
    expect(await left(theirs)).toEqual(WHOLE);

    // They commented on my post and liked it, and I commented on theirs: only what is mine goes.
    const post = await scene(mine, other);
    const onTheirs = await seedComment({ postId: theirs.postId, accountId: mine }, db);
    expect(await left(theirs)).toEqual({ ...WHOLE, comments: 2 });
    await cleanPosts({ posts: [post.postId], comments: [onTheirs], accounts: [mine] }, db);
    expect(await left(post)).toEqual(NOTHING);
    expect(await left(theirs)).toEqual(WHOLE);
  });
});
