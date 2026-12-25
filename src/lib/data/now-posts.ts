// People's posts in the feed (docs/specs/network-3-posts, C24, C25, C30, C36; PLAN §2 d): the newest
// posts of a reach, and of what a person follows. ./now.ts puts them among the record's events.
//
//   a post on a work                 wherever the feed puts the work (placeWhere), and in the country
//   one on a place's page            in that place and every place above it, not in those inside it
//   one on an office's or a firm's   in the country
//
// "Following" holds the posts on the followed pages, on the works they cover and on the pages of the
// places inside a followed one. A post whose page is no longer in the data is in no feed (C30).
//
// Nothing here is remembered from one request to the next, so a hidden post is gone at once. The two
// lists take the database last, because the test database has no `pub` (now-posts.int.test.ts makes one).

import 'server-only';
import type { Fragment } from 'postgres';
import { currentAccount } from '../auth/session';
import { sql, type Sql } from '../db';
import type { Lang, Translator } from '../i18n';
import { getT } from '../i18n/server';
import { postItems } from '../posts/items';
import { postsLive } from '../posts/live';
import { keyTime, PLACE_NOW, postViews, type PostKey, type PostViewer } from '../posts/read';
import { shownWhere } from '../posts/visible';
import type { NowPostItem } from './now';
import { placeWhere, type FollowScope } from './now-scope';

/** Posts among the events: for whom, and in which words. */
export interface NowPosts {
  viewer: PostViewer;
  lang: Lang;
  t: Translator;
  /** The chip "People's posts" (C25): posts alone. */
  only?: boolean;
}

/** What the feed's addresses and the map's page ask with. Undefined while posts are off: the feed is then as it was. */
export async function nowPosts(only = false): Promise<NowPosts | undefined> {
  if (!postsLive()) return undefined;
  const [viewer, words] = await Promise.all([currentAccount(), getT()]);
  return { viewer, ...words, only };
}

/** One look at the posts: those of these days in Dhaka, both ends in, after the last one shown; the newest `take`. */
export interface PostsPart {
  from: string;
  to: string;
  after: PostKey | null;
  take: number;
}

/** A post that belongs here: where it stands in the list, and the ids the device's "You follow" mark goes by. */
export interface FoundPost extends PostKey {
  /** The day it was posted, "YYYY-MM-DD" (Dhaka). */
  date: string;
  officeId: string | null;
  firmId: string | null;
  /** A work's union, upazila and district; for a place's page the place and those above it. */
  placeIds: string[];
}

/** For each kind of page, which of its posts belong here: a condition on pub.work `w`, on a place (PLACE_IDS), and on app.post `p`. */
interface Pages {
  work: Fragment;
  place: Fragment;
  office: Fragment;
  firm: Fragment;
}

/** A place page's place and those above it; the page's own old id too, when another place has taken over from it. */
const PLACE_IDS = sql`array[was.place_id, pl.place_id, pl.parent_id, pl.district_id, pl.division_id]`;

const COUNTRY: Pages = { work: sql`true`, place: sql`true`, office: sql`true`, firm: sql`true` };

/** The newest posts of a place's feed. */
export async function postsOfReach({ placeId, tier }: { placeId: string; tier: string }, part: PostsPart, db: Sql = sql): Promise<FoundPost[]> {
  const pages = tier === 'national' ? COUNTRY : { work: placeWhere(placeId, tier), place: sql`${placeId} = any(${PLACE_IDS})`, office: sql`false`, firm: sql`false` };
  return newestOf(pages, part, db);
}

/** The newest posts of what a person follows (followingWhere); a followed country is the country's feed. */
export async function postsOfFollows(scope: FollowScope | null, part: PostsPart, db: Sql = sql): Promise<FoundPost[]> {
  if (!scope) return [];
  const { covers, country, places, offices, firms } = scope;
  const pages = country ? COUNTRY : { work: covers, place: sql`${PLACE_IDS} && ${places}`, office: sql`p.page_id = any(${offices})`, firm: sql`p.page_id = any(${firms})` };
  return newestOf(pages, part, db);
}

/**
 * From the newest post down, asking of each whether its page belongs here, until there are enough.
 * `offset 0` keeps the planner to that order: posts are few and works are 1.29 million, and left free
 * it began with all the works of a division (src/lib/posts/read.ts listedOn).
 */
async function newestOf(pages: Pages, { from, to, after, take }: PostsPart, db: Sql): Promise<FoundPost[]> {
  const found = await db<FoundPost[]>`
    select p.post_id as id, ${keyTime(sql`p.created_at`)} as at, (p.created_at at time zone 'Asia/Dhaka')::date::text as date,
           here.office_id::text as "officeId", here.firm_id::text as "firmId", array_remove(here.place_ids, null) as "placeIds"
      from app.post p
      cross join lateral (
        select w.office_id, w.firm_id, array[w.union_id, w.upazila_id, w.district_id] as place_ids
          from pub.record r join pub.work w on w.work_id = r.work_id
         where p.page_kind = 'work' and r.record_id = p.page_id and ${pages.work}
        union all
        select null, null, array[pl.place_id, pl.parent_id, pl.district_id, pl.division_id]
          from pub.place was join pub.place pl on pl.place_id = ${PLACE_NOW}
         where p.page_kind = 'place' and was.place_id = p.page_id and ${pages.place}
        union all
        select o.office_id, null, '{}' from pub.office o
         where p.page_kind = 'office' and o.office_id = case when p.page_kind = 'office' then p.page_id::bigint end and ${pages.office}
        union all
        select null, f.firm_id, '{}' from pub.firm f
         where p.page_kind = 'firm' and f.firm_id = case when p.page_kind = 'firm' then p.page_id::bigint end and ${pages.firm}
        offset 0) here
     where ${shownWhere('p')}
       and p.created_at >= ${from}::date::timestamp at time zone 'Asia/Dhaka' and p.created_at < (${to}::date + 1)::timestamp at time zone 'Asia/Dhaka'
       ${after ? sql`and (p.created_at, p.post_id) < (${after.at}::timestamptz, ${after.id})` : sql``}
     order by p.created_at desc, p.post_id desc
     limit ${take}`;
  // An upazila's district is both its parent and its district.
  return found.map((post) => ({ ...post, placeIds: [...new Set(post.placeIds)] }));
}

/** These posts as the feed shows them, in their order; one that has been hidden since they were found is left out. */
export async function nowPostItems(found: readonly FoundPost[], { viewer, lang, t }: NowPosts, now: Date): Promise<NowPostItem[]> {
  const posts = await postItems(await postViews(found.map((p) => p.id), viewer), { lang, t, now });
  const byId = new Map(found.map((p) => [p.id, p]));
  return posts.flatMap((post) => {
    const at = byId.get(post.id);
    return at ? [{ type: 'post', key: `post:${post.id}`, date: at.date, post, officeId: at.officeId, firmId: at.firmId, placeIds: at.placeIds }] : [];
  });
}
