// Pages to follow (docs/specs/network-1-pages-feed/PLAN.md §2h): for the feed's place, the upazila and
// its district, the offices that buy the most works there, the firms holding the most contracts there
// and the largest works under way there, each with the number that is its reason. A union or
// pourashava is answered for its upazila: a union's own numbers are too few to rank by. The answer
// is the same for everyone and changes with the build and the day ("under way" reads today), so it
// is kept in memory (memo). Measured 24 Dec 2026: busiest upazila 0.09 s warm / 0.7 s cold, a city
// corporation 0.18 / 1.3 s, a district 0.8-0.95 s, a division 0.9-1.2 s, the country 0.45 s.

import 'server-only';
import type { Fragment } from 'postgres';
import { sql } from '../db';
import { isValueKind } from '../i18n/glossary';
import { SUGGEST_GROUP, type SuggestAnswer, type SuggestArea } from '../now/suggest-pick';
import { memo } from './memo';
import { getPlace, type PlaceDetail } from './places';
import { feedClock } from './sections';

interface Scope {
  place: PlaceDetail;
  area: SuggestArea;
  /** The works counted: a filter on `pub.work_place wp`, or null for the whole country. */
  where: Fragment | null;
  /** The places offered, in order. */
  placeIds: string[];
}

/** The place itself, or what stands for it now (21 unions sit under an upazila made part of a city corporation). */
async function currentPlace(placeId: string): Promise<PlaceDetail | null> {
  const place = await getPlace(placeId);
  if (place && place.status !== 'current' && place.successorId) return (await getPlace(place.successorId)) ?? place;
  return place;
}

async function scopeOf(placeId: string): Promise<Scope | null> {
  let place = await currentPlace(placeId);
  if (!place) return null;
  if ((place.tier === 'union' || place.tier === 'pourashava') && place.parentId) {
    const parent = await currentPlace(place.parentId);
    if (parent) place = parent;
  }
  const withDistrict = (id: string) => (place.districtId && place.districtId !== id ? [id, place.districtId] : [id]);
  switch (place.tier) {
    case 'upazila':
      return { place, area: 'upazila', where: sql`wp.upazila_id = ${place.placeId}`, placeIds: withDistrict(place.placeId) };
    case 'city_corporation':
      return { place, area: 'city', where: sql`wp.upazila_id = ${place.placeId}`, placeIds: withDistrict(place.placeId) };
    case 'district':
      return { place, area: 'district', where: sql`wp.district_id = ${place.placeId}`, placeIds: [place.placeId] };
    case 'division':
      return {
        place,
        area: 'division',
        where: sql`wp.district_id in (select d.place_id from pub.place d where d.tier = 'district' and d.parent_id = ${place.placeId})`,
        placeIds: [place.placeId],
      };
    case 'national':
      return { place, area: 'country', where: null, placeIds: [] };
    default:
      return null;
  }
}

interface Row {
  kind: 'place' | 'office' | 'firm' | 'work';
  id: string;
  name: string | null;
  name_en: string | null;
  tier: string | null;
  n: number | null;
  value_taka: string | null;
  value_kind: string | null;
  headline_bn: string | null;
  headline_en: string | null;
  title: string | null;
}

/** The suggestions for a place, or null for a place that is not known. */
export async function suggestFor(placeId: string): Promise<SuggestAnswer | null> {
  const scope = await scopeOf(placeId);
  if (!scope) return null;
  const today = feedClock().today;
  return memo(`suggest:${scope.place.placeId}:${today}`, () => compute(scope, today));
}

async function compute(scope: Scope, today: string): Promise<SuggestAnswer> {
  const n = SUGGEST_GROUP;
  // Under way and not past its end date: a work that is late reads as "overdue" in the feed, and
  // a suggestion is never a finger pointed at a work.
  const underWay = sql`w.stage = 'under_way' and not coalesce(w.overdue, false) and w.planned_completion >= ${today}::date and w.value_taka > 0 and w.anchor_record_id is not null`;
  const rows = scope.where
    ? await sql<Row[]>`
        with x as materialized (select distinct wp.work_id from pub.work_place wp where ${scope.where}),
        ws as materialized (
          select w.work_id, w.office_id, w.firm_id, (${underWay}) as is_open, w.value_taka
            from x join pub.work w on w.work_id = x.work_id),
        o as (select office_id, count(*)::int as n from ws where office_id is not null group by 1 order by n desc, office_id limit ${n}),
        f as (select firm_id, count(*)::int as n from ws where firm_id is not null group by 1 order by n desc, firm_id limit ${n}),
        k as (select work_id from ws where is_open order by value_taka desc, work_id limit ${n})
        select 'office' as kind, o.office_id::text as id, po.name, null as name_en, null as tier, o.n, null as value_taka, null as value_kind,
               null as headline_bn, null as headline_en, null as title
          from o join pub.office po on po.office_id = o.office_id
        union all
        select 'firm', f.firm_id::text, pf.name, null, null, f.n, null, null, null, null, null
          from f join pub.firm pf on pf.firm_id = f.firm_id
        union all
        select 'work', w.anchor_record_id, null, null, null, null, w.value_taka::text, w.value_kind, w.headline_bn, w.headline_en, coalesce(w.title_en, w.title_bn)
          from k join pub.work w on w.work_id = k.work_id
        union all
        select 'place', p.place_id, p.name_bn, p.name_en, p.tier, coalesce(s.n_works, 0)::int, null, null, null, null, null
          from pub.place p left join pub.place_summary s on s.place_id = p.place_id
         where p.place_id = any(${scope.placeIds}::text[])`
    : await sql<Row[]>`
        (select 'office' as kind, o.office_id::text as id, o.name, null as name_en, null as tier, o.n_works::int as n, null as value_taka,
                null as value_kind, null as headline_bn, null as headline_en, null as title
           from pub.office o where o.n_works > 0 order by o.n_works desc, o.office_id limit ${n})
        union all
        (select 'firm', f.firm_id::text, f.name, null, null, f.n_contracts::int, null, null, null, null, null
           from pub.firm f where f.n_contracts > 0 order by f.n_contracts desc, f.firm_id limit ${n})
        union all
        (select 'work', w.anchor_record_id, null, null, null, null, w.value_taka::text, w.value_kind, w.headline_bn, w.headline_en, coalesce(w.title_en, w.title_bn)
           from pub.work w where ${underWay} order by w.value_taka desc, w.work_id limit ${n})`;
  return toAnswer(scope, rows);
}

function toAnswer(scope: Scope, rows: Row[]): SuggestAnswer {
  const answer: SuggestAnswer = { placeId: scope.place.placeId, area: scope.area, places: [], offices: [], firms: [], works: [] };
  const byNumber = (a: number, b: number) => b - a;
  for (const r of rows) {
    if (r.kind === 'place') answer.places.push({ kind: 'place', id: r.id, tier: r.tier ?? '', nameBn: r.name ?? '', nameEn: r.name_en ?? '', nWorks: r.n ?? 0 });
    else if (r.kind === 'office') answer.offices.push({ kind: 'office', id: r.id, name: r.name ?? '', nWorks: r.n ?? 0 });
    else if (r.kind === 'firm') answer.firms.push({ kind: 'firm', id: r.id, name: r.name ?? '', nContracts: r.n ?? 0 });
    else
      answer.works.push({
        kind: 'work',
        id: r.id,
        headlineBn: r.headline_bn,
        headlineEn: r.headline_en,
        title: r.title,
        valueTaka: r.value_taka ?? '0',
        valueKind: isValueKind(r.value_kind) ? r.value_kind : null,
      });
  }
  // `union all` keeps no order: put each group back in its own.
  answer.places.sort((a, b) => scope.placeIds.indexOf(a.id) - scope.placeIds.indexOf(b.id));
  answer.offices.sort((a, b) => byNumber(a.nWorks, b.nWorks));
  answer.firms.sort((a, b) => byNumber(a.nContracts, b.nContracts));
  answer.works.sort((a, b) => byNumber(Number(a.valueTaka), Number(b.valueTaka)));
  return answer;
}

