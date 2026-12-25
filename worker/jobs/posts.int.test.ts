// The worker's round over the photo files of posts (docs/specs/network-3-posts, C7, C17), on the test
// database and a folder of its own.

import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeJpeg } from '../../src/lib/contrib/testing/images';
import type { Sql } from '../../src/lib/db';
import { storePostPhoto } from '../../src/lib/posts/photos';
import { cleanPosts, seedMember, seedPost } from '../../src/lib/posts/testing';
import { testSql } from '../../src/test/db';
import { JOBS, type JobContext } from '.';

const db = testSql() as unknown as Sql;
const job = JOBS.find((j) => j.name === 'posts')!;
const NOW = new Date();
const context = (sql: Sql = db, now = NOW): JobContext => ({ sql, now, getState: async () => null, setState: async () => {} });
const accounts: string[] = [];
let data: string;
let jpeg: Buffer;
let me: string;

const files = async () => (await readdir(join(data, 'uploads'), { recursive: true })).filter((f) => f.endsWith('.webp'));
const upload = async (hoursAgo = 0) => {
  const { photoId } = await storePostPhoto(jpeg, me, { db });
  const [{ name }] = await db<{ name: string }[]>`update app.post_photo set created_at = ${new Date(NOW.getTime() - hoursAgo * 3600_000)} where photo_id = ${photoId} returning stored_name as name`;
  return { photoId, name };
};
const inTrash = async () => (await db<{ stored_name: string }[]>`select stored_name from app.photo_trash`).map((r) => r.stored_name);

beforeAll(async () => {
  data = await mkdtemp(join(tmpdir(), 'e2e-posts-job-'));
  vi.stubEnv('DESHMAP_DATA_DIR', data);
  // The files of deleted photos go whether posts are switched on or not.
  vi.stubEnv('DESHMAP_NET_POSTS', 'off');
  jpeg = await makeJpeg(400, 300);
  me = await seedMember({ displayName: 'e2e posts job' }, db);
  accounts.push(me);
});
// Lines that other tests on this database have left: their files are in no folder of this test.
beforeEach(() => db`delete from app.photo_trash`);
afterAll(async () => {
  await cleanPosts({ accounts }, db);
  await db`delete from app.account where account_id = any(${accounts})`;
  vi.unstubAllEnvs();
  await rm(data, { recursive: true, force: true });
  await db.end({ timeout: 5 });
});

describe('the job "posts"', () => {
  it('destroys the files of photos that are gone, and uploads that were in no post for a day', async () => {
    const [deleted, old, young] = [await upload(), await upload(24.1), await upload(23.9)];
    const attached = await upload(48);
    const { postId } = await seedPost({ accountId: me }, db);
    await db`update app.post_photo set post_id = ${postId}, seq = 1, taken_at = now() where photo_id = ${attached.photoId}`;
    await db`delete from app.post_photo where photo_id = ${deleted.photoId}`;
    expect(await job.due(context())).toBe(true);
    expect(await job.run(context())).toBe('photo files destroyed 2, failed 0, uploads in no post 1');
    expect((await files()).sort()).toEqual([young, attached].flatMap(({ name }) => [`${name}.t.webp`, `${name}.webp`]).sort());
    expect((await db<{ photo_id: string }[]>`select photo_id from app.post_photo where account_id = ${me}`).map((r) => r.photo_id).sort()).toEqual([young.photoId, attached.photoId].sort());
    expect(old.photoId).not.toBe(young.photoId);
    expect(await inTrash()).toEqual([]);
    expect(await job.due(context())).toBe(false);
  });

  it('leaves a file alone whose row is only being written, and destroys it when that has not come in an hour', async () => {
    const { photoId, name } = await upload();
    const since = async (minutes: number) => {
      await db`delete from app.photo_trash`;
      await db`insert into app.photo_trash (stored_name, since) values (${name}, ${new Date(NOW.getTime() + minutes * 60_000)})`;
    };
    await since(30);
    expect(await job.due(context())).toBe(false);
    expect(await job.run(context())).toBe('photo files destroyed 0, failed 0, uploads in no post 0');
    expect(await files()).toContain(`${name}.webp`);
    await since(0);
    expect(await job.due(context())).toBe(true);
    expect(await job.run(context())).toBe('photo files destroyed 1, failed 0, uploads in no post 0');
    expect(await files()).not.toContain(`${name}.webp`);
    await db`delete from app.post_photo where photo_id = ${photoId}`;
    await db`delete from app.photo_trash`;
  });

  it('goes on past a file that cannot be destroyed, and tries that one again', async () => {
    const [stuck, fine] = [await upload(), await upload()];
    // A folder stands where the file was: removing it as a file fails.
    await rm(join(data, 'uploads', `${stuck.name}.webp`));
    await mkdir(join(data, 'uploads', `${stuck.name}.webp`));
    await db`delete from app.post_photo where photo_id = any(${[stuck.photoId, fine.photoId]})`;
    expect(await job.run(context())).toBe('photo files destroyed 1, failed 1, uploads in no post 0');
    expect(await inTrash()).toEqual([stuck.name]);
    await rm(join(data, 'uploads', `${stuck.name}.webp`), { recursive: true });
    expect(await job.run(context())).toBe('photo files destroyed 1, failed 0, uploads in no post 0');
    expect(await inTrash()).toEqual([]);
  });

  it('has nothing to do on a database without the tables of posts', async () => {
    const undo = new Error('undo');
    let due: boolean | null = null;
    await db
      .begin(async (tx) => {
        await tx`alter table app.photo_trash rename to e2e_photo_trash`;
        due = await job.due(context(tx as unknown as Sql));
        throw undo;
      })
      .catch((error: unknown) => {
        if (error !== undo) throw error;
      });
    expect(due).toBe(false);
  });
});
