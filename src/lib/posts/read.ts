// Reading posts (docs/specs/network-3-posts, C18, C30, C36, C73): the posts a page lists, how many
// there are, and one post at its own address. Every screen that shows a post gets it here, as a
// PostView (./types.ts).
//
// Which posts a page lists is worked out from `pub` at each read, because works move between builds:
//   a work             its own, whichever of its record ids a post names
//   a place            its own, those of a place it has replaced, and those of every work in it
//   an office, a firm  its own and those of its works
// A union's own posts are not on its upazila's page: carrying them there is the feed's work. A post
// whose page is no longer in the data is on no page; it is read at its address with the title it kept.
//
// A list is the same for everybody, the author too: what is hidden, waits or was removed is in none.
// At its own address the author still reads a post that waits or is hidden, whole.
//
// Reads start from app.post and join outward: posts are few, works are 1.29 million. Each takes the
// database last, because the test database has no `pub` (read.int.test.ts makes one in a transaction).

import 'server-only';
import { createHash } from 'node:crypto';
import type { Fragment } from 'postgres';
import { workHeadline } from '@/components/work/WorkCard';
import { officeNameFor } from '../ai/organizations';
import type { Account } from '../auth/session';
import type { PhotoTag } from '../contrib/rules';
import { openCursor, sealCursor } from '../data/cursor-seal';
import { placeWhere } from '../data/now-scope';
import type { PlanStale } from '../data/types';
import { sql, type Sql } from '../db';
import { normaliseFollowId } from '../follow/types';
import { isPlaceTier, placeName, planDateKind, type Lang, type StageKey } from '../i18n';
import { IDENTITY_ID } from '../identity/token';
import { memberMark } from './mark';
import type { OwnView, PageKind, PageRef, PostList, PostPageView, PostPhotoView, PostState, PostView } from './types';
import { commentShownWhere, shownWhere } from './visible';

/** Posts in one request of a list (C18). */
export const POSTS_PAGE = 20;

/** Who reads: the signed-in member (currentAccount()), or null for a visitor. It decides `mine` and `liked`, never which posts a list holds. */
export type PostViewer = Pick<Account, 'accountId'> | null;

/* ───────────── what a page lists ───────────── */

/**
 * Where a list stopped: the last post (or comment) shown. The time is text with its microseconds; through a
 * JavaScript date they would be lost, and a post could be shown twice or never.
 */
export interface PostKey {
  at: string;
  id: string;
}

const KEY_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

export function packKey({ at, id }: PostKey): string {
  return Buffer.from(JSON.stringify([at, id])).toString('base64url');
}

/** A key as a cursor holds it, `[at, id]`; null for anything else. */
export function postKeyOf(value: unknown): PostKey | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [at, id] = value as unknown[];
  return typeof at === 'string' && KEY_TIME.test(at) && typeof id === 'string' && IDENTITY_ID.test(id) ? { at, id } : null;
}

/** A post's time as its key holds it. */
export function keyTime(createdAt: Fragment): Fragment {
  return sql`to_char(${createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

function unpackKey(raw: string): PostKey | null {
  try {
    return postKeyOf(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
  } catch {
    return null;
  }
}

/** The place that stands for `was` now, as its page does: itself, or the one that replaced it (never replaced itself: etl/build/30_place.sql). */
export const PLACE_NOW = sql`coalesce(case when was.status <> 'current' then was.successor_id end, was.place_id)`;

/** The newest `take` posts after a key: one request of a list. */
interface Part {
  after: PostKey | null;
  take: number;
}

/**
 * The posts of a page as a query of `post_id` and `created_at`: all of them, or one part. The list
 * and its count read this one query. Null when there is no such page.
 */
async function listedOn(kind: PageKind, id: string, db: Sql): Promise<((part?: Part) => Fragment) | null> {
  // The ids by which a post can name this page, and the works whose posts it lists too (a condition on pub.work w).
  let ids: string[];
  let works: Fragment | null;
  if (kind === 'work') {
    const records = await db<{ record_id: string }[]>`
      select r.record_id from pub.record asked join pub.record r on r.work_id = asked.work_id where asked.record_id = ${id}`;
    ids = records.map((r) => r.record_id);
    works = null;
  } else if (kind === 'place') {
    const [place] = await db<{ place_id: string; tier: string; ids: string[] }[]>`
      select p.place_id, p.tier,
             array(select q.place_id from pub.place q where q.place_id = p.place_id or (q.successor_id = p.place_id and q.status <> 'current')) as ids
        from pub.place was join pub.place p on p.place_id = ${PLACE_NOW}
       where was.place_id = ${id}`;
    ids = place?.ids ?? [];
    works = place ? placeWhere(place.place_id, place.tier) : null;
  } else {
    const there = kind === 'office' ? await db`select 1 from pub.office where office_id = ${id}` : await db`select 1 from pub.firm where firm_id = ${id}`;
    ids = there.length ? [id] : [];
    works = kind === 'office' ? sql`w.office_id = ${id}` : sql`w.firm_id = ${id}`;
  }
  if (ids.length === 0) return null;

  return (part) => {
    const older = part?.after ? sql`and (p.created_at, p.post_id) < (${part.after.at}::timestamptz, ${part.after.id})` : sql``;
    // In each half, so that the posts of a busy page are found among the newest without a look at all of them.
    const newest = part ? sql`order by p.created_at desc, p.post_id desc limit ${part.take}` : sql``;
    const own = sql`
      select p.post_id, p.created_at from app.post p
       where p.page_kind = ${kind} and p.page_id = any(${ids}) and ${shownWhere('p')} ${older} ${newest}`;
    if (!works) return own;
    // Every post on a work, then whether that work is here; `offset 0` keeps the planner to it. Left
    // free it takes each place for an average one and starts from the works of a whole division: seconds.
    const ofWorks = sql`
      select p.post_id, p.created_at from app.post p
        join pub.record r on r.record_id = p.page_id
        cross join lateral (select from pub.work w where w.work_id = r.work_id and ${works} offset 0) here
       where p.page_kind = 'work' and ${shownWhere('p')} ${older} ${newest}`;
    return sql`(${own}) union all (${ofWorks})`;
  };
}

/** Where a list goes on, and how many requests it has taken; null for a cursor that is not a live one of this list. */
export function continueFrom(cursor: string | null | undefined, scope: string): { after: PostKey | null; depth: number } | null {
  if (!cursor) return { after: null, depth: 0 };
  const opened = openCursor(cursor, scope);
  const after = opened && unpackKey(opened.raw);
  return opened && after ? { after, depth: opened.depth } : null;
}

export interface PostsOptions {
  /** `next` of the request before. */
  cursor?: string | null;
  viewer?: PostViewer;
  /** Fewer than POSTS_PAGE: the latest few, for the map's sheets. */
  limit?: number;
}

/**
 * The posts a page lists, newest first, 20 at a time (C18). A page that is not in the data lists
 * none. Null for a cursor that is forged or of another list.
 */
export async function postsOfPage(ref: PageRef, { cursor, viewer = null, limit = POSTS_PAGE }: PostsOptions = {}, db: Sql = sql): Promise<PostList | null> {
  const id = normaliseFollowId(ref.kind, ref.id);
  if (!id) return { posts: [], next: null };
  // "place:BD:…" is the country's: cursor-seal.ts ends that list after five requests, every other after ten.
  const scope = `${ref.kind}:${id}:posts`;
  const from = continueFrom(cursor, scope);
  if (!from) return null;
  const listed = await listedOn(ref.kind, id, db);
  if (!listed) return { posts: [], next: null };

  const size = Math.min(limit, POSTS_PAGE);
  const take = size + 1; // one more, to know whether the list goes on
  const found = await db<PostKey[]>`
    select l.post_id as id, ${keyTime(sql`l.created_at`)} as at
      from (${listed({ after: from.after, take })}) l
     order by l.created_at desc, l.post_id desc
     limit ${take}`;
  const keys = found.slice(0, size);
  const posts = await postViews(keys.map((k) => k.id), viewer, db);
  const raw = found.length > size ? packKey(keys[keys.length - 1]!) : null;
  const next = sealCursor(raw, scope, from.depth + 1);
  return raw && !next ? { posts, next, ended: true } : { posts, next };
}

/**
 * How many posts the page lists, by the condition of the list; those past the list's end count too
 * (C73). It looks at every post there is: a first request without `next` is the whole list already,
 * and needs no count.
 */
export async function postsCount(ref: PageRef, db: Sql = sql): Promise<number> {
  const id = normaliseFollowId(ref.kind, ref.id);
  const listed = id && (await listedOn(ref.kind, id, db));
  if (!listed) return 0;
  const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from (${listed()}) l`;
  return n;
}

/* ───────────── a post as a reader gets it ───────────── */

interface PostRow {
  post_id: string;
  account_id: string | null;
  display_name: string | null;
  state: PostState;
  created_at: Date;
  body: string;
  like_count: number;
  liked: boolean;
  comments: number;
  page_kind: PageKind;
  page_id: string;
  title_bn: string;
  title_en: string;
  stage_then: StageKey | null;
  plan_stale_then: boolean;
  /** The page as it is now: its own id, null when it is gone, and what its heading is made of. */
  now_id: string | null;
  headline_bn: string | null;
  headline_en: string | null;
  work_title: string | null;
  tier: string | null;
  place_bn: string | null;
  place_en: string | null;
  party: string | null;
  /** In their order; null when it has none. */
  photos: PhotoRow[] | null;
}

/** A photo as the post's own row holds it, in JSON. */
interface PhotoRow {
  photo_id: string;
  stored_name: string;
  width: number;
  height: number;
  thumb_width: number;
  thumb_height: number;
  tag: PhotoTag | null;
  rough: boolean;
  at_site: boolean;
  tier: string | null;
  place_bn: string | null;
  place_en: string | null;
  parent_tier: string | null;
  parent_bn: string | null;
  parent_en: string | null;
}

/** A place with its tier: "Alopara Upazila". Empty without a place. */
function placeWords(tier: string | null, nameBn: string | null, nameEn: string | null, lang: Lang): string {
  return tier && isPlaceTier(tier) ? placeName({ tier, nameBn: nameBn ?? '', nameEn: nameEn ?? '' }, lang) : '';
}

/** What the page of a post calls itself today, by the words of the page itself. */
function headingNow(r: PostRow, lang: Lang): string {
  switch (r.page_kind) {
    case 'work':
      return workHeadline({ headlineBn: r.headline_bn, headlineEn: r.headline_en, title: r.work_title }, lang);
    case 'place':
      return placeWords(r.tier, r.place_bn, r.place_en, lang);
    case 'office':
      return officeNameFor(r.party ?? '', lang);
    case 'firm':
      return r.party ?? '';
  }
}

function toPage(r: PostRow): PostPageView {
  if (r.now_id === null) return { kind: r.page_kind, id: r.page_id, titleBn: r.title_bn, titleEn: r.title_en, gone: true };
  return { kind: r.page_kind, id: r.now_id, titleBn: headingNow(r, 'bn') || r.title_bn, titleEn: headingNow(r, 'en') || r.title_en, gone: false };
}

/**
 * The words an old plan had on the day of the post. A post keeps that it was old, not in which words;
 * those go by the record it names, as on that record's card (toCard): "no tender seen", or "no later
 * news" where no tender is expected. The page can have another main record by now.
 */
export function oldPlanThen({ page_id, plan_stale_then }: Pick<PostRow, 'page_id' | 'plan_stale_then'>): PlanStale | false {
  return plan_stale_then && (planDateKind(page_id) ? 'council' : true);
}

/** A few letters for a photo's address that change when its picture does, and say nothing of the file's name. */
export function photoVersion(storedName: string): string {
  return createHash('sha256').update(storedName).digest('base64url').slice(0, 8);
}

function toPhoto(r: PhotoRow): PostPhotoView {
  const where = (lang: Lang) => [placeWords(r.tier, r.place_bn, r.place_en, lang), placeWords(r.parent_tier, r.parent_bn, r.parent_en, lang)].filter(Boolean).join(', ') || null;
  return {
    id: r.photo_id,
    v: photoVersion(r.stored_name),
    width: r.width,
    height: r.height,
    thumbWidth: r.thumb_width,
    thumbHeight: r.thumb_height,
    tag: r.tag,
    placeBn: where('bn'),
    placeEn: where('en'),
    rough: r.rough,
    atSite: r.at_site,
  };
}

/** `shown`: what everybody may see. `own`: this reader's, waiting and hidden ones too, at a post's own address. `own_all`: the removed ones as well, for ownPosts(). */
type Reach = 'shown' | 'own' | 'own_all';

/**
 * These posts with their pages, photos and counts, in the order asked. One look at the database for
 * all of it: a post that changes meanwhile is never shown without its photos.
 */
async function readViews(ids: string[], viewer: PostViewer, reach: Reach, db: Sql): Promise<PostView[]> {
  if (ids.length === 0) return [];
  const me = viewer?.accountId ?? null;
  const theirs = sql`p.account_id = ${me} ${reach === 'own_all' ? sql`` : sql`and p.state <> 'removed'`}`;
  const readAt = Date.now(); // before the look: what is written after it is newer
  const posts = await db<PostRow[]>`
    select p.post_id, p.account_id, a.display_name, p.created_at, p.body, p.like_count, p.page_kind, p.page_id, p.title_bn, p.title_en, p.stage_then, p.plan_stale_then,
           case when p.state = 'public' and not ${shownWhere('p')} then 'hidden' else p.state end as state,
           exists (select 1 from app.post_like l where l.post_id = p.post_id and l.account_id = ${me}) as liked,
           (select count(*)::int from app.post_comment c where c.post_id = p.post_id and ${commentShownWhere('c')}) as comments,
           (select json_agg(seen order by seen.seq) from (
              select f.seq, f.photo_id, f.stored_name, f.width, f.height, f.thumb_width, f.thumb_height, f.tag, f.rough, f.at_site,
                     pl.tier, pl.name_bn as place_bn, pl.name_en as place_en, up.tier as parent_tier, up.name_bn as parent_bn, up.name_en as parent_en
                from app.post_photo f
                left join pub.place was on was.place_id = f.place_id
                left join pub.place pl on pl.place_id = ${PLACE_NOW}
                left join pub.place up on pl.tier in ('union', 'pourashava') and up.place_id = pl.parent_id
               where f.post_id = p.post_id) seen) as photos,
           coalesce(w.anchor_record_id, pl.place_id, o.office_id::text, f.firm_id::text) as now_id,
           w.headline_bn, w.headline_en, coalesce(w.title_en, w.title_bn) as work_title,
           pl.tier, pl.name_bn as place_bn, pl.name_en as place_en, coalesce(o.name, f.name) as party
      from app.post p
      left join app.account a on a.account_id = p.account_id
      left join pub.record r on p.page_kind = 'work' and r.record_id = p.page_id
      left join pub.work w on w.work_id = r.work_id
      left join pub.place was on p.page_kind = 'place' and was.place_id = p.page_id
      left join pub.place pl on pl.place_id = ${PLACE_NOW}
      left join pub.office o on o.office_id = case when p.page_kind = 'office' then p.page_id::bigint end
      left join pub.firm f on f.firm_id = case when p.page_kind = 'firm' then p.page_id::bigint end
     where p.post_id = any(${ids}) and ${reach === 'shown' ? shownWhere('p') : theirs}`;
  const byId = new Map(
    posts.map((r) => [
      r.post_id,
      {
        id: r.post_id,
        state: r.state,
        name: r.display_name,
        mark: r.account_id === null ? null : memberMark(r.account_id),
        mine: me !== null && r.account_id === me,
        at: r.created_at.toISOString(),
        page: toPage(r),
        stageThen: r.stage_then,
        planStaleThen: oldPlanThen(r),
        body: r.body,
        photos: (r.photos ?? []).map(toPhoto),
        likes: r.like_count,
        liked: r.liked,
        comments: r.comments,
        readAt,
      } satisfies PostView,
    ]),
  );
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** These posts, in the order asked, as a list shows them: one that is not shown to everybody is left out. */
export async function postViews(ids: string[], viewer: PostViewer = null, db: Sql = sql): Promise<PostView[]> {
  return readViews(ids, viewer, 'shown', db);
}

/**
 * One post at its own address. `hidden`: there is a post, and only its author still reads it.
 * `removed`: by a moderator, for everybody. Null: there is none, or it waits for a moderator, which
 * is told to nobody but its author.
 */
export async function getPost(id: string, viewer: PostViewer = null, db: Sql = sql): Promise<PostView | 'hidden' | 'removed' | null> {
  if (!IDENTITY_ID.test(id)) return null;
  const [post] = await db<{ state: PostState; shown: boolean; mine: boolean }[]>`
    select p.state, ${shownWhere('p')} as shown, coalesce(p.account_id = ${viewer?.accountId ?? null}, false) as mine
      from app.post p where p.post_id = ${id}`;
  if (!post) return null;
  if (post.state === 'removed') return 'removed';
  if (!post.shown && !post.mine) return post.state === 'waiting' ? null : 'hidden';
  const [view] = await readViews([id], viewer, post.shown ? 'shown' : 'own', db);
  // Hidden, removed or deleted between the two reads: say what it is now.
  return view ?? getPost(id, viewer, db);
}

/* ───────────── a member's own ───────────── */

interface OwnRow extends PostKey {
  kind: OwnView['kind'];
  created_at: Date;
  state: PostState;
  rule: string | null;
  /** Of a comment: the post it stands under, and its words unless it was removed. */
  on_post: string | null;
  body: string | null;
}

/**
 * What a member has posted and commented, newest first, 20 at a time, in every state: for that member
 * alone (C27), whom the session names and no address does. With `only`, those of these ids. Of what a
 * moderator has removed the words and photos stay behind. Null for a cursor that is forged or another member's.
 *
 * This list has no end: C73 keeps other people's posts from being collected, and here a member finds
 * what to take away (C7).
 */
export async function ownPosts(accountId: string, { cursor, only }: { cursor?: string | null; only?: readonly string[] } = {}, db: Sql = sql): Promise<{ posts: OwnView[]; next: string | null } | null> {
  const scope = `own:${accountId}`;
  const from = continueFrom(cursor, scope);
  if (!from) return null;
  const { after } = from;
  const part = (id: Fragment, at: Fragment) =>
    only
      ? sql`and ${id} = any(${only as string[]})`
      : sql`${after ? sql`and (${at}, ${id}) < (${after.at}::timestamptz, ${after.id})` : sql``} order by ${at} desc, ${id} desc limit ${POSTS_PAGE + 1}`;
  const rows = await db<OwnRow[]>`
    select l.*, ${keyTime(sql`l.created_at`)} as at from (
      (select 'post' as kind, p.post_id as id, p.created_at, case when p.state = 'public' and not ${shownWhere('p')} then 'hidden' else p.state end as state,
              p.removed_rule as rule, null as on_post, null as body
         from app.post p where p.account_id = ${accountId} ${part(sql`p.post_id`, sql`p.created_at`)})
      union all
      -- Public and still not shown: hidden by its own clock, unless its whole post is not shown, which is said in other words.
      (select 'comment', c.comment_id, c.created_at,
              case when c.state = 'public' and not ${commentShownWhere('c')} and exists (select 1 from app.post p where p.post_id = c.post_id and ${shownWhere('p')}) then 'hidden' else c.state end,
              c.removed_rule, c.post_id, case when c.state <> 'removed' then c.body end
         from app.post_comment c where c.account_id = ${accountId} ${part(sql`c.comment_id`, sql`c.created_at`)})
    ) l
    order by l.created_at desc, l.id desc ${only ? sql`` : sql`limit ${POSTS_PAGE + 1}`}`;
  const shown = only ? rows : rows.slice(0, POSTS_PAGE);
  const [mine, commented] = await Promise.all([
    readViews(shown.filter((r) => r.kind === 'post').map((r) => r.id), { accountId }, 'own_all', db),
    readViews([...new Set(shown.flatMap((r) => r.on_post ?? []))], null, 'shown', db),
  ]);
  const views = new Map(mine.map((v) => [v.id, v]));
  const pages = new Map(commented.map((v) => [v.id, v.page]));
  const posts = shown.flatMap((r): OwnView[] => {
    const own = { id: r.id, at: r.created_at.toISOString(), rule: r.rule };
    if (r.on_post !== null) return [{ ...own, kind: 'comment', state: r.state, comment: { postId: r.on_post, page: pages.get(r.on_post) ?? null, body: r.body ?? '' } }];
    const post = views.get(r.id); // none: deleted between the two looks
    return post ? [{ ...own, kind: 'post', state: post.state, post: post.state === 'removed' ? { ...post, body: '', photos: [] } : post }] : [];
  });
  const last = rows.length > shown.length ? shown.at(-1)! : null;
  // Always as after the first request: cursor-seal.ts ends a list by that number.
  return { posts, next: sealCursor(last && packKey(last), scope, 1) };
}
