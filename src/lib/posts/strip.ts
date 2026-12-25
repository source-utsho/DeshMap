// The strip under a post, "In the record: …" (docs/specs/network-3-posts, C22): the facts of the
// post's page as that page's header gives them today and, for a work whose stage has changed since,
// what it was on the day of the post.
//
// The header's rules are used here, not written again: toCard decides a work's stage, and the
// functions of src/components/page/facts.tsx make the words. Only the columns those rules need are
// read; strip.test.ts holds the list of them, and nothing of an election is on it (C50).

import 'server-only';
import { firmWords, officeWords, placeWords } from '@/components/page/facts';
import { officeNameFor } from '../ai/organizations';
import { toCard, type CardRow } from '../data/card';
import { feedClock } from '../data/sections';
import type { PlaceRef } from '../data/types';
import { sql } from '../db';
import { planDateKind, type AnyPlaceTier, type Lang, type StageKey, type Translator } from '../i18n';
import { firmPath, officePath, placePath, workPath } from '../ids';
import { PAGE_KINDS, type PageKind, type PageRef, type Strip } from './types';

/** What a post keeps that its strip needs (app.post): its page and, for a work, the chip of the day it was posted. */
export interface StripPost {
  page: PageRef;
  stageThen: StageKey | null;
  planStaleThen: boolean;
}

/** Whom the strips are for. */
interface Reader {
  lang: Lang;
  t: Translator;
  /** Today in Dhaka, which a work's stage is read against (feedClock). */
  today: string;
}

type Strips = Promise<Map<string, Strip>>;

/** Each row's strip, by the page id the post keeps. */
const byPage = <Row extends { page_id: string }>(rows: readonly Row[], strip: (row: Row) => Strip) => new Map(rows.map((row) => [row.page_id, strip(row)]));

/* ───────────── a work ───────────── */

/** What the chip and the type of a work are worked out from. */
type WorkRow = Pick<CardRow, 'anchor_record_id' | 'work_type' | 'stage' | 'overdue' | 'status_published' | 'closes_at' | 'planned_completion' | 'plan_stale'>;

/** The rest of a work's card. No header shows it, so it is not read. */
const NOT_READ: Omit<CardRow, keyof WorkRow> = {
  work_id: '', feed_stage: null, headline_bn: null, headline_en: null, title_bn: null, title_en: null, value_taka: null, value_kind: null,
  stage_at: null, signed_at: null, best_precision: null, row_precision: null, firm_id: null, firm_name: null, office_id: null, office_name: null,
  place_id: null, place_tier: null, place_name_bn: null, place_name_en: null, place_slug: null,
};

async function workStrips(ids: string[], { today }: Reader): Strips {
  const rows = await sql<(WorkRow & { page_id: string })[]>`
    select r.record_id as page_id, w.anchor_record_id, w.work_type, w.stage, w.overdue, w.status_published, w.closes_at,
           w.planned_completion::text as planned_completion, w.plan_stale
      from pub.record r
      join pub.work w on w.work_id = r.work_id
     where r.record_id = any(${ids}::text[])`;
  return byPage(rows, (row) => {
    const { recordId, stage, planStale, workType } = toCard({ ...NOT_READ, ...row }, today);
    return { kind: 'work', href: workPath(recordId || row.page_id), stage, ...(planStale && { planStale }), workType };
  });
}

/**
 * The stage of the day of the post, when the work has another one now. Only the stage is compared: a
 * plan that has grown old since is still a plan. A post keeps that its plan was old, not in which
 * words; those go by the record it names, as on a card (toCard): "no tender seen", or "no later
 * news" where no tender is expected.
 */
function ofThatDay({ page, stageThen, planStaleThen }: StripPost, now: StageKey): Pick<Extract<Strip, { kind: 'work' }>, 'thatDay'> {
  if (!stageThen || stageThen === now) return {};
  return { thatDay: { stage: stageThen, ...(planStaleThen && { planStale: planDateKind(page.id) ? 'council' : true }) } };
}

/* ───────────── a place, an office, a firm ───────────── */

/** A place that is named in the facts of another page. */
interface NamedRow {
  named_id: string | null;
  named_tier: AnyPlaceTier;
  named_bn: string;
  named_en: string;
  named_slug: string;
}

const namedPlace = (row: NamedRow): PlaceRef | null =>
  row.named_id === null ? null : { placeId: row.named_id, tier: row.named_tier, nameBn: row.named_bn, nameEn: row.named_en, slug: row.named_slug };

/** A place that was replaced stands for its successor, as its page does. The build makes sure that a successor is current itself. */
async function placeStrips(ids: string[], { lang, t }: Reader): Strips {
  const rows = await sql<(NamedRow & { page_id: string; place_id: string; slug: string; tier: AnyPlaceTier; population: number | null })[]>`
    select f.place_id as page_id, p.place_id, p.slug, p.tier, p.population,
           n.place_id as named_id, n.tier as named_tier, n.name_bn as named_bn, n.name_en as named_en, n.slug as named_slug
      from pub.place f
      join pub.place p on p.place_id = case when f.status <> 'current' and f.successor_id is not null then f.successor_id else f.place_id end
      left join pub.place n on n.place_id = p.parent_id
     where f.place_id = any(${ids}::text[])`;
  return byPage(rows, (row) => ({
    kind: 'place',
    href: placePath({ placeId: row.place_id, slug: row.slug }),
    ...placeWords(row, namedPlace(row), lang, t),
  }));
}

async function officeStrips(ids: string[], { lang }: Reader): Strips {
  const rows = await sql<(NamedRow & { page_id: string; name: string; organization: string | null })[]>`
    select o.office_id::text as page_id, o.name, o.organization,
           n.place_id as named_id, n.tier as named_tier, n.name_bn as named_bn, n.name_en as named_en, n.slug as named_slug
      from pub.office o
      left join pub.place n on n.place_id = o.district_id
     where o.office_id = any(${ids}::bigint[])`;
  return byPage(rows, (row) => {
    const href = officePath(row.page_id);
    const words = officeWords({ organization: row.organization, district: namedPlace(row) }, lang);
    return words
      ? { kind: 'office', href, organization: words.organization, district: words.district?.name ?? null }
      : { kind: 'name', href, name: officeNameFor(row.name, lang) };
  });
}

async function firmStrips(ids: string[], { t }: Reader): Strips {
  const rows = await sql<{ page_id: string; name: string; address: string | null }[]>`
    select f.firm_id::text as page_id, f.name, f.address from pub.firm f where f.firm_id = any(${ids}::bigint[])`;
  return byPage(rows, (row) => {
    const href = firmPath(row.page_id);
    const words = firmWords(row, t);
    return words ? { kind: 'firm', href, ...words } : { kind: 'name', href, name: row.name };
  });
}

/* ───────────── the strips of posts ───────────── */

const STRIPS: Record<PageKind, (ids: string[], reader: Reader) => Strips> = { work: workStrips, place: placeStrips, office: officeStrips, firm: firmStrips };

/**
 * The strip of each post, in the order given; null where the post's page is no longer in the data
 * (C30). One query for each kind of page among the posts, however many there are.
 */
export async function stripsOf(posts: readonly StripPost[], { lang, t, now }: { lang: Lang; t: Translator; now?: Date }): Promise<(Strip | null)[]> {
  const reader = { lang, t, today: feedClock(now).today };
  const found = new Map<PageKind, Map<string, Strip>>();
  await Promise.all(
    PAGE_KINDS.map(async (kind) => {
      const ids = new Set(posts.filter((post) => post.page.kind === kind).map((post) => post.page.id));
      if (ids.size > 0) found.set(kind, await STRIPS[kind]([...ids], reader));
    }),
  );
  return posts.map((post) => {
    const strip = found.get(post.page.kind)?.get(post.page.id) ?? null;
    return strip?.kind === 'work' ? { ...strip, ...ofThatDay(post, strip.stage) } : strip;
  });
}
