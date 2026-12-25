// Making and deleting a post (docs/specs/network-3-posts, C3, C7, C8; PLAN §2 o, t). The model for
// whatever else a member writes. The page, and the places of its photos, are read from `pub` with the
// app's own client; the post is written to `db`, so the integration tests write to the test database.
//
// A post is made in one transaction, which takes its locks in one order: the member's account, their
// limits, the post, its photos and the pin they offer, the day's count last. When it is refused or
// fails, all of it is undone: it uses up nothing of a limit, and two posts at one moment cannot both
// have the last place.

import 'server-only';
import { contactKeys } from '../auth/contact';
import { getWork } from '../data';
import { sql as defaultSql, type Sql } from '../db';
import { quietly } from '../db/quietly';
import { rateLimit } from '../http/rate-limit';
import { IDENTITY_ID, newIdentityId } from '../identity/token';
import { resolvePage } from './page';
import { attachPhotos, offerPin, placePhotos, type NewPhoto, type PhotoRefusal, type PinDevice } from './photos';
import { postSettings } from './settings';
import { tally } from './tally';
import { checkPostText } from './text';
import type { PageRef, PostState } from './types';
import { shownWhere } from './visible';

/** Where and when it is written, and by which settings: the app's own unless a test gives them. */
export interface PostContext {
  db?: Sql;
  now?: Date;
  env?: Record<string, string | undefined>;
}

/* ───────────── the limits of one member ───────────── */

/** One limit: the name the answer gives it, its bucket in app.rate_limit, and how many in an hour or in a day in Dhaka. */
export interface MemberLimit<Name extends string> {
  name: Name;
  bucket: string;
  max: number;
  per: 'hour' | 'day';
}

/** rateLimit's days start at midnight UTC. Six hours on, they are the days of Dhaka (UTC+6 the whole year). */
const DHAKA_AHEAD_MS = 6 * 3600_000;

/**
 * Counts one act of a member against these limits, in the act's own transaction. Null: it is within
 * all of them. Else the limit that holds the member longest, and for how many seconds: the caller
 * undoes the transaction, and the count with it. An act names its limits in the same order every
 * time, or two acts of one member could wait for each other.
 */
export async function countAct<Name extends string>(
  tx: Sql,
  accountId: string,
  limits: readonly MemberLimit<Name>[],
  now: Date,
): Promise<{ reason: Name; retryAfterSec: number } | null> {
  let over: { reason: Name; retryAfterSec: number } | null = null;
  for (const { name, bucket, max, per } of limits) {
    const day = per === 'day';
    const rule = { bucket, key: accountId, limit: max, windowSec: day ? 86_400 : 3_600 };
    const { allowed, retryAfterSec } = await rateLimit(rule, tx, day ? new Date(now.getTime() + DHAKA_AHEAD_MS) : now);
    if (!allowed && retryAfterSec > (over?.retryAfterSec ?? 0)) over = { reason: name, retryAfterSec };
  }
  return over;
}

/* ───────────── making one ───────────── */

export interface NewPost {
  accountId: string;
  /** Made by the sheet for these words and sent with every try (C6): 22 characters. */
  key: string;
  /** `here`: the page of the union, else the upazila, that its first photo was taken in (C15). */
  page: PageRef | { kind: 'here' };
  /** A post is words, or photos, or both. */
  body: string;
  /** Up to four, in the order they are shown. */
  photos?: readonly NewPhoto[];
  /** For "Pin it here". Without one no pin is offered. */
  device?: PinDevice | null;
}

export type CreatePost =
  /** `made` is false for a second try: the post of the first one. `pinOffered` when "Pin it here" was ticked: whether a pin now waits for a moderator. */
  | { ok: true; made: boolean; postId: string; state: PostState; pinOffered?: boolean }
  | { ok: false; reason: 'no_such_page' | 'empty_post' | 'post_too_long' | 'signed_out' | 'blocked' | 'photos_not_found' }
  /** The first photo whose position is not taken. */
  | { ok: false; reason: PhotoRefusal; photoId: string }
  | { ok: false; reason: 'posts_per_hour' | 'posts_per_day'; retryAfterSec: number };

/** Undoes the transaction and is the answer all the same. */
export class NotMade<Answer> extends Error {
  constructor(readonly answer: Answer) {
    super('nothing new');
  }
}

/** One act of a member in one transaction, as `quietly`: what `NotMade` carries out of it is an answer too, with nothing written. */
export async function writeOr<Answer>(work: (tx: Sql) => Promise<Answer>, db: Sql): Promise<Answer> {
  try {
    return await quietly(work, db);
  } catch (error) {
    if (error instanceof NotMade) return error.answer as Answer;
    throw error;
  }
}

/**
 * The first lock of every such act: the member's account, held until the end. An account that is
 * deleted or blocked now is so before this act or after it, and whoever then takes away what the member
 * wrote finds this too. Null: they may write; else why not.
 */
export async function holdMember(tx: Sql, accountId: string): Promise<'signed_out' | 'blocked' | null> {
  const [account] = await tx<{ blocked: boolean }[]>`select blocked_at is not null as blocked from app.account where account_id = ${accountId} for share`;
  return account ? (account.blocked ? 'blocked' : null) : 'signed_out';
}

/** The post this member has made with this key, in whatever state it is. */
async function postOfKey(accountId: string, key: string, db: Sql): Promise<CreatePost | null> {
  const [row] = await db<{ post_id: string; state: PostState }[]>`
    select post_id, state from app.post where account_id = ${accountId} and client_key = ${key}`;
  return row ? { ok: true, made: false, postId: row.post_id, state: row.state } : null;
}

/**
 * A member's post on one page, public at once (C5). The same key again is a second try after an
 * answer that was lost: it gets the first post, whatever has changed since, and counts for nothing.
 */
export async function createPost({ accountId, key, page: ref, body, photos = [], device = null }: NewPost, ctx: PostContext = {}): Promise<CreatePost> {
  const { db = defaultSql, now = new Date() } = ctx;
  const settings = postSettings(ctx.env);
  const first = await postOfKey(accountId, key, db);
  if (first) return first;
  const named = ref.kind === 'here' ? null : await resolvePage(ref, now);
  if (ref.kind !== 'here' && !named) return { ok: false, reason: 'no_such_page' };
  const placed = await placePhotos(photos, settings, now);
  if (!placed.ok) return placed;
  const here = placed.photos[0]?.pageId;
  const page = named ?? (here ? await resolvePage({ kind: 'place', id: here }, now) : null);
  if (!page) return { ok: false, reason: 'no_such_page' };
  const words = checkPostText(body);
  if (!words.ok && !(words.reason === 'empty' && photos.length > 0)) return { ok: false, reason: words.reason === 'empty' ? 'empty_post' : 'post_too_long' };

  // What the photos need, before the transaction: whether they show the work's site, and the key for their spots.
  const work = photos.length > 0 && page.kind === 'work' ? await getWork(page.id, { now }) : null;
  const keys = photos.length > 0 ? (ctx.env ? contactKeys(ctx.env.DESHMAP_CONTACT_KEY) : contactKeys()) : null;

  return writeOr<CreatePost>(async (tx) => {
    const refused = await holdMember(tx, accountId);
    if (refused) throw new NotMade<CreatePost>({ ok: false, reason: refused });

    const over = await countAct(
      tx,
      accountId,
      [
        { name: 'posts_per_hour', bucket: 'posts:acct', max: settings.postsPerHour, per: 'hour' },
        { name: 'posts_per_day', bucket: 'posts:acct:day', max: settings.postsPerDay, per: 'day' },
      ],
      now,
    );
    // A first try may have been in the middle of this when the second looked for it above. The count
    // is one row for both, so by now it is through, and it may have taken the last place.
    if (over) throw new NotMade<CreatePost>((await postOfKey(accountId, key, tx)) ?? { ok: false, ...over });

    const postId = newIdentityId();
    const [row] = await tx<{ post_id: string; state: PostState }[]>`
      insert into app.post (post_id, account_id, client_key, page_kind, page_id, title_bn, title_en, stage_then, plan_stale_then, body, photo_count, created_at)
      values (${postId}, ${accountId}, ${key}, ${page.kind}, ${page.id}, ${page.titleBn}, ${page.titleEn}, ${page.stage}, ${page.planStale}, ${words.ok ? words.text : ''}, ${photos.length}, ${now})
      on conflict (account_id, client_key) do update set client_key = excluded.client_key
      returning post_id, state`;
    if (row.post_id !== postId) throw new NotMade<CreatePost>({ ok: true, made: false, postId: row.post_id, state: row.state });

    if (keys && !(await attachPhotos(tx, placed.photos, { postId, accountId, work, keys }))) throw new NotMade<CreatePost>({ ok: false, reason: 'photos_not_found' });
    const pinOffered = placed.photos.some((photo) => photo.pinHere) ? await offerPin(tx, placed.photos, { accountId, work, device, now }) : undefined;
    await tally(tx, 'made', now);
    return { ok: true, made: true, postId, state: row.state, pinOffered };
  }, db);
}

/* ───────────── deleting one ───────────── */

/**
 * Deletes a member's own post at once, in any state (C7): its comments, photos and likes go with it by
 * the table's own rules, and the photo files into the trash. Nothing is given back to the limits, and
 * the day's count stays (C53). `not_yours`: somebody else's, which everybody can read; of any other there
 * is nothing to say but that it is not there.
 */
export async function deletePost({ accountId, postId }: { accountId: string; postId: string }, ctx: PostContext = {}): Promise<'deleted' | 'not_yours' | 'not_there'> {
  if (!IDENTITY_ID.test(postId)) return 'not_there';
  const { db = defaultSql } = ctx;
  const gone = await db`delete from app.post where post_id = ${postId} and account_id = ${accountId}`;
  if (gone.count === 1) return 'deleted';
  const theirs = await db`select 1 from app.post p where p.post_id = ${postId} and ${shownWhere('p')}`;
  return theirs.count === 1 ? 'not_yours' : 'not_there';
}
