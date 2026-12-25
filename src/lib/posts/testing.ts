// Posts made straight in the database, for the tests of network step 3 (docs/specs/network-3-posts).
// Never import this from the app.
//
// Every helper takes the database last. An integration test passes its own client (testSql(), the
// test database); an end-to-end spec leaves it out and gets the one its server uses (e2eDb()). Each
// refuses the live database before it writes anything. Rows are invented; a test removes its own
// with cleanPosts() and leaves everybody else's alone: other sessions use the same database.

import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { e2eAccount, type E2eAccount } from '../auth/testing/e2e';
import type { PhotoTag } from '../contrib/rules';
import { e2eDb } from '../contrib/testing/e2e';
import type { Sql } from '../db';
import type { StageKey } from '../i18n';
import { newIdentityId } from '../identity/token';
import type { NoticeKind, PageRef, PostState } from './types';

/* ───────────── never the live database ───────────── */

const asked = new WeakSet<object>();

/** Throws when `db` is the live database (its name is `deshmap`). For any helper that writes posts. */
export async function refuseLive(db: Sql): Promise<void> {
  if (asked.has(db)) return;
  const [{ name }] = await db<{ name: string }[]>`select current_database() as name`;
  if (name === 'deshmap') throw new Error('This is the live database: test posts are made in a scratch one only (scripts/x4-scratch-db.sh).');
  asked.add(db);
}

/* ───────────── what a test starts from ───────────── */

/** A record id of the right form that is in no data (a council line of made-up hexadecimal digits): the page of a post whose record is gone (C30). */
export function goneRecordId(): string {
  return `L-${randomBytes(6).toString('hex')}`;
}

/** An account to post under, with no way to sign in: for integration tests. Its id. Delete it after cleanPosts(). */
export async function seedMember({ displayName = `test member ${randomBytes(3).toString('hex')}` }: { displayName?: string } = {}, db: Sql = e2eDb()): Promise<string> {
  await refuseLive(db);
  const accountId = newIdentityId();
  await db`insert into app.account (account_id, display_name, webauthn_user_id) values (${accountId}, ${displayName}, ${randomBytes(32).toString('base64url')})`;
  return accountId;
}

/** One photo of a seeded post: the row only, and its address finds nothing to serve, unless `picture` gives it files. */
export interface SeedPhoto {
  tag?: PhotoTag | null;
  /** Where everybody reads it was taken: a union, or an upazila with `rough`. */
  placeId?: string | null;
  rough?: boolean;
  atSite?: boolean;
  takenAt?: Date;
  /** The locked spot. Left out: made-up bytes that no key opens. */
  spot?: Buffer | null;
  /** With a clear copy kept beside a blurred photo, as after a blur somebody asked for. */
  clear?: boolean;
  /** A small WebP, written as its file at both sizes, where the server of an end-to-end run reads it (DESHMAP_DATA_DIR). */
  picture?: Buffer;
}

export interface SeededPhoto {
  photoId: string;
  storedName: string;
  clearName: string | null;
}

/** A post as a test wants to find it: the columns of app.post by name, everything but the author with a default. */
export interface SeedPost {
  /** Its author; null: a post left up by a member who has gone ("A citizen"). */
  accountId: string | null;
  /** Default: a work of its own that is in no data (goneRecordId), so the post is on nobody else's page. */
  page?: PageRef;
  titleBn?: string;
  titleEn?: string;
  /** For a work: its stage on the day of the post. */
  stageThen?: StageKey | null;
  planStaleThen?: boolean;
  body?: string;
  state?: PostState;
  /** With state `removed` (default there: a rule that is in no list, and now). */
  removedRule?: string;
  removedNote?: string | null;
  removedAt?: Date;
  reportRound?: number;
  /** When a request for removal hides it: in the past, it is hidden now. */
  clockDueAt?: Date | null;
  /** The number alone, with no rows in app.post_like. */
  likeCount?: number;
  photos?: SeedPhoto[];
  createdAt?: Date;
}

export interface SeededPost {
  postId: string;
  photos: SeededPhoto[];
}

const storedName = () => {
  const name = randomBytes(24).toString('base64url');
  return `${name.slice(0, 2)}/${name}`;
};

/** The posts seedPost() made in this process: whose each is, and its photos' files. A post that is gone tells neither any more. */
const seeded = new Map<string, { accountId: string | null; files: string[] }>();

/** A post in any state, with its photos. */
export async function seedPost(post: SeedPost, db: Sql = e2eDb()): Promise<SeededPost> {
  await refuseLive(db);
  const postId = newIdentityId();
  const page = post.page ?? { kind: 'work', id: goneRecordId() };
  const removed = post.state === 'removed';
  const createdAt = post.createdAt ?? new Date();
  const photos = (post.photos ?? []).map((photo) => ({ ...photo, photoId: newIdentityId(), storedName: storedName(), clearName: photo.clear ? storedName() : null }));
  for (const { picture, storedName: name } of photos) {
    if (!picture) continue;
    const file = join(process.env.DESHMAP_DATA_DIR!, 'uploads', name);
    await mkdir(dirname(file), { recursive: true });
    for (const size of ['.webp', '.t.webp']) await writeFile(`${file}${size}`, picture);
  }
  await db.begin(async (tx) => {
    await tx`
      insert into app.post (post_id, account_id, page_kind, page_id, title_bn, title_en, stage_then, plan_stale_then, body,
                            state, removed_at, removed_rule, removed_note, report_round, clock_due_at, like_count, photo_count, created_at)
      values (${postId}, ${post.accountId}, ${page.kind}, ${page.id}, ${post.titleBn ?? 'পরীক্ষার পাতা'}, ${post.titleEn ?? 'A test page'},
              ${post.stageThen ?? null}, ${post.planStaleThen ?? false}, ${post.body ?? 'পরীক্ষার পোস্ট'},
              ${post.state ?? 'public'}, ${removed ? (post.removedAt ?? new Date()) : null}, ${removed ? (post.removedRule ?? 'test_rule') : null},
              ${post.removedNote ?? null}, ${post.reportRound ?? 0}, ${post.clockDueAt ?? null}, ${post.likeCount ?? 0}, ${photos.length}, ${createdAt})`;
    for (const [i, photo] of photos.entries()) {
      await tx`
        insert into app.post_photo (photo_id, account_id, post_id, seq, tag, stored_name, clear_name, width, height, bytes,
                                    thumb_width, thumb_height, thumb_bytes, taken_at, place_id, rough, at_site, spot, created_at)
        values (${photo.photoId}, ${post.accountId}, ${postId}, ${i + 1}, ${photo.tag ?? null}, ${photo.storedName}, ${photo.clearName}, 1600, 1200, 240000,
                480, 360, 24000, ${photo.takenAt ?? createdAt}, ${photo.placeId ?? null}, ${photo.rough ?? false}, ${photo.atSite ?? false},
                ${photo.spot === undefined ? randomBytes(80) : photo.spot}, ${createdAt})`;
    }
  });
  seeded.set(postId, { accountId: post.accountId, files: photos.flatMap((p) => (p.clearName ? [p.storedName, p.clearName] : [p.storedName])) });
  return { postId, photos: photos.map(({ photoId, storedName: stored, clearName }) => ({ photoId, storedName: stored, clearName })) };
}

export interface SeedComment {
  postId: string;
  /** Its author; null: a comment left up by a member who has gone. */
  accountId: string | null;
  body?: string;
  state?: PostState;
  removedRule?: string;
  removedAt?: Date;
  reportRound?: number;
  clockDueAt?: Date | null;
  createdAt?: Date;
}

/** A comment in any state, on a post that exists. Its id. */
export async function seedComment(comment: SeedComment, db: Sql = e2eDb()): Promise<string> {
  await refuseLive(db);
  const commentId = newIdentityId();
  const removed = comment.state === 'removed';
  await db`
    insert into app.post_comment (comment_id, post_id, account_id, body, state, removed_at, removed_rule, report_round, clock_due_at, created_at)
    values (${commentId}, ${comment.postId}, ${comment.accountId}, ${comment.body ?? 'পরীক্ষার মন্তব্য'}, ${comment.state ?? 'public'},
            ${removed ? (comment.removedAt ?? new Date()) : null}, ${removed ? (comment.removedRule ?? 'test_rule') : null},
            ${comment.reportRound ?? 0}, ${comment.clockDueAt ?? null}, ${comment.createdAt ?? new Date()})`;
  return commentId;
}

/** Something a member was told, as addNotice() of ./notices.ts writes it, which an end-to-end spec cannot load. New unless `seenAt` is given. Its id. */
export async function seedNotice(notice: { accountId: string; kind: NoticeKind; postId: string; commentId?: string; rule?: string; note?: string; createdAt?: Date; seenAt?: Date }, db: Sql = e2eDb()): Promise<string> {
  await refuseLive(db);
  const [{ id }] = await db<{ id: string }[]>`
    insert into app.member_notice (account_id, kind, post_id, comment_id, rule, note, created_at, seen_at)
    values (${notice.accountId}, ${notice.kind}, ${notice.postId}, ${notice.commentId ?? null}, ${notice.rule ?? null}, ${notice.note ?? null}, ${notice.createdAt ?? new Date()}, ${notice.seenAt ?? null})
    returning notice_id::text as id`;
  return id;
}

/**
 * A post for an end-to-end spec, by a signed-in member made for it (E2E_NET3=1): sign a browser in
 * with `author.cookie`. Pass an `author` to post again under the same member. Afterwards
 * cleanPosts({ accounts }), then cleanSignup() of src/lib/auth/testing/e2e.ts, in that order.
 */
export async function e2ePost({ author, ...post }: Omit<SeedPost, 'accountId'> & { author?: E2eAccount } = {}): Promise<SeededPost & { author: E2eAccount }> {
  await refuseLive(e2eDb());
  const by = author ?? (await e2eAccount());
  return { ...(await seedPost({ ...post, accountId: by.accountId })), author: by };
}

/* ───────────── and what it leaves behind ───────────── */

/**
 * Removes what a test made: these posts and comments, and everything these accounts posted,
 * uploaded, commented and were told, with their photo files. A post takes its comments, photos and
 * likes with it. The accounts themselves stay: delete them AFTER this, because an account deleted
 * first leaves its posts up under no name, and nothing finds them again.
 *
 * A post the test has deleted itself is cleaned up after as well: what others were told of it, and
 * the files seedPost() gave it. Files the app made for it (an upload, a blur) are then named nowhere
 * but in app.photo_trash: a test that deletes such a post reads their names first and removes them.
 */
export async function cleanPosts({ posts = [], comments = [], accounts = [] }: { posts?: string[]; comments?: string[]; accounts?: string[] }, db: Sql = e2eDb()): Promise<void> {
  await refuseLive(db);
  const known = [...seeded].filter(([id, post]) => posts.includes(id) || (post.accountId !== null && accounts.includes(post.accountId)));
  const named = await db<{ name: string }[]>`
    select n.name from app.post_photo f left join app.post p on p.post_id = f.post_id
     cross join lateral unnest(array[f.stored_name, f.clear_name]) as n (name)
     where n.name is not null and (p.post_id = any(${posts}) or p.account_id = any(${accounts}) or f.account_id = any(${accounts}))`;
  const files = [...known.flatMap(([, post]) => post.files), ...named.map((r) => r.name)];
  const deleted = await db<{ post_id: string }[]>`delete from app.post where post_id = any(${posts}) or account_id = any(${accounts}) returning post_id`;
  const gone = [...posts, ...known.map(([id]) => id), ...deleted.map((r) => r.post_id)];
  await db`delete from app.post_comment where comment_id = any(${comments}) or account_id = any(${accounts})`;
  await db`delete from app.post_photo where account_id = any(${accounts})`; // uploads that are in no post
  await db`delete from app.member_notice where account_id = any(${accounts}) or post_id = any(${gone}) or comment_id = any(${comments})`;
  // The worker would destroy these files; a test does not wait for it.
  await db`delete from app.photo_trash where stored_name = any(${files})`;
  const dir = process.env.DESHMAP_DATA_DIR;
  if (dir) for (const name of files) for (const size of ['.webp', '.t.webp']) await rm(join(dir, 'uploads', `${name}${size}`), { force: true });
}
