// What everybody may see of posts and comments (docs/specs/network-3-posts, PLAN §2 a), in the test
// database: one of each state, and the 24-hour clock compared at the moment of reading.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { cleanPosts, seedComment, seedPost, type SeedPost } from './testing';
import { POST_STATES } from './types';
import { commentShownWhere, shownWhere } from './visible';

const db = testSql() as unknown as Sql;
const MINUTE = 60_000;
const past = new Date(Date.now() - MINUTE);
const soon = new Date(Date.now() + 60 * MINUTE);

const posts: Record<string, string> = {};
const comments: Record<string, string> = {};

async function post(name: string, options: Omit<SeedPost, 'accountId'> = {}): Promise<void> {
  posts[name] = (await seedPost({ accountId: null, ...options }, db)).postId;
}

/** The names of the posts, or comments, that are shown. */
async function shownPosts(): Promise<string[]> {
  const rows = await db<{ id: string }[]>`select p.post_id as id from app.post p where p.post_id = any(${Object.values(posts)}) and ${shownWhere('p')}`;
  return Object.keys(posts).filter((name) => rows.some((r) => r.id === posts[name]));
}
async function shownComments(): Promise<string[]> {
  const rows = await db<{ id: string }[]>`select c.comment_id as id from app.post_comment c where c.comment_id = any(${Object.values(comments)}) and ${commentShownWhere('c')}`;
  return Object.keys(comments).filter((name) => rows.some((r) => r.id === comments[name]));
}

beforeAll(async () => {
  for (const state of POST_STATES) await post(state, { state });
  await post('clock due', { clockDueAt: past });
  await post('clock running', { clockDueAt: soon });

  // On the public post: a comment of each state, and one of each clock.
  for (const state of POST_STATES) comments[state] = await seedComment({ postId: posts.public, accountId: null, state }, db);
  comments['clock due'] = await seedComment({ postId: posts.public, accountId: null, clockDueAt: past }, db);
  comments['clock running'] = await seedComment({ postId: posts.public, accountId: null, clockDueAt: soon }, db);
  // A public comment on every other post.
  for (const name of ['waiting', 'hidden', 'removed', 'clock due', 'clock running']) comments[`on ${name}`] = await seedComment({ postId: posts[name], accountId: null }, db);
});

afterAll(async () => {
  await cleanPosts({ posts: Object.values(posts) }, db);
  await db.end({ timeout: 5 });
});

describe('shownWhere', () => {
  it('shows a public post, and no other state', async () => {
    expect(await shownPosts()).toEqual(['public', 'clock running']);
  });

  it('hides a post the moment its clock is due, with no write', async () => {
    const id = posts['clock running'];
    await db`update app.post set clock_due_at = now() + interval '1 second' where post_id = ${id}`;
    expect(await shownPosts()).toContain('clock running');
    await new Promise((r) => setTimeout(r, 1_100));
    expect(await shownPosts()).not.toContain('clock running');
    await db`update app.post set clock_due_at = ${soon} where post_id = ${id}`;
  });

  it('is one true or false for every row, so it can stand beside `or` and be read as a column', async () => {
    const rows = await db<{ id: string; shown: boolean | null; either: boolean }[]>`
      select p.post_id as id, ${shownWhere('p')} as shown, (${shownWhere('p')} or p.post_id = ${posts.hidden}) as either
        from app.post p where p.post_id = any(${Object.values(posts)})`;
    expect(rows).toHaveLength(Object.keys(posts).length);
    for (const row of rows) expect([true, false]).toContain(row.shown);
    expect(rows.filter((r) => r.either).map((r) => r.id).sort()).toEqual([posts.public, posts['clock running'], posts.hidden].sort());
  });
});

describe('commentShownWhere', () => {
  it('shows a public comment only while its post is shown', async () => {
    expect(await shownComments()).toEqual(['public', 'clock running', 'on clock running']);
  });

  it('counts the comments everybody can see', async () => {
    const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.post_comment c where c.post_id = ${posts.public} and ${commentShownWhere('c')}`;
    expect(n).toBe(2);
  });
});
