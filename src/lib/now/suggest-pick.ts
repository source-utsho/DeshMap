// Pages to follow (docs/specs/network-1-pages-feed/SPEC.md A20–A22): which suggestions the row shows
// and why. The server answers once per place (src/lib/data/suggest.ts); the device takes out what it
// already follows, shows six, and fills a freed slot in place from the rest. Every reason is a number
// from the record (works, contracts, value), never a judgement and never a count of people.

import type { ValueKind } from '../i18n/glossary';

/** Cards in the row. */
export const SUGGEST_ROW = 6;
/** At most this many of each kind in one answer (offices, firms, works). */
export const SUGGEST_GROUP = 6;

/** What the numbers in the reasons cover: the feed's place, widened to an upazila at the smallest. */
export type SuggestArea = 'upazila' | 'city' | 'district' | 'division' | 'country';

export interface PlaceSuggestion {
  kind: 'place';
  id: string;
  tier: string;
  nameBn: string;
  nameEn: string;
  nWorks: number;
}
export interface OfficeSuggestion {
  kind: 'office';
  id: string;
  name: string;
  nWorks: number;
}
export interface FirmSuggestion {
  kind: 'firm';
  id: string;
  name: string;
  nContracts: number;
}
export interface WorkSuggestion {
  kind: 'work';
  /** The record id: the work's address is `/w/<id>` and it is followed by it. */
  id: string;
  headlineBn: string | null;
  headlineEn: string | null;
  title: string | null;
  valueTaka: string;
  valueKind: ValueKind | null;
}

export type Suggestion = PlaceSuggestion | OfficeSuggestion | FirmSuggestion | WorkSuggestion;

export type SuggestKind = Suggestion['kind'];

export interface SuggestAnswer {
  /** The place the numbers are for (a union's answer is its upazila's). */
  placeId: string;
  area: SuggestArea;
  places: PlaceSuggestion[];
  offices: OfficeSuggestion[];
  firms: FirmSuggestion[];
  works: WorkSuggestion[];
}

/** The same key the follow store uses (`followKey`), so "already followed" is one lookup. */
export function suggestionKey(s: Pick<Suggestion, 'kind' | 'id'>): string {
  return `${s.kind}:${s.id}`;
}

const GROUPS = [
  ['place', 'places'],
  ['office', 'offices'],
  ['firm', 'firms'],
  ['work', 'works'],
] as const;

/** The order the row draws from: one of each kind in turn, so six cards show every kind there is. */
export function rowOrder(answer: SuggestAnswer): Suggestion[] {
  const lists: Suggestion[][] = GROUPS.map(([, field]) => answer[field]);
  const out: Suggestion[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const list of lists) if (i < list.length) out.push(list[i]!);
  }
  return out;
}

/**
 * The keys the row shows now. `shown` is what it showed before: a card still offered keeps its
 * slot, a followed one gives its slot to the next unused key in `order`, and slots with nothing to
 * fill them go. With nothing shown yet, the first `n` unfollowed keys.
 */
export function pickRow(order: readonly string[], followed: ReadonlySet<string>, shown: readonly string[], n = SUGGEST_ROW): string[] {
  const offered = new Set(order);
  const kept = shown.slice(0, n).map((k) => (offered.has(k) && !followed.has(k) ? k : null));
  const used = new Set(shown);
  const spare = order.filter((k) => !followed.has(k) && !used.has(k));
  const row: string[] = [];
  for (const k of kept) {
    if (k) row.push(k);
    else if (spare.length) row.push(spare.shift()!);
  }
  while (row.length < n && spare.length) row.push(spare.shift()!);
  return row;
}

export interface SuggestGroup {
  kind: SuggestKind;
  items: Suggestion[];
}

/** "See all": Places, Offices, Firms, Works, each without what is followed; empty groups left out. */
export function groupAll(answer: SuggestAnswer, followed: ReadonlySet<string>): SuggestGroup[] {
  return GROUPS.map(([kind, field]) => ({ kind, items: (answer[field] as Suggestion[]).filter((s) => !followed.has(suggestionKey(s))) })).filter((g) => g.items.length > 0);
}

/**
 * The name a work goes by as a page to follow: the record's own title when it has one, because the
 * plain headline is often the same for several works of a place ("Road work in Kapasia") or says
 * nothing ("Government work"), and two cards that read alike cannot be told apart. Null when the
 * record has neither; the caller then says so in the visitor's language.
 */
export function workPageName(work: Pick<WorkSuggestion, 'headlineBn' | 'headlineEn' | 'title'>, lang: 'bn' | 'en'): string | null {
  const own = lang === 'bn' ? work.headlineBn : work.headlineEn;
  const other = lang === 'bn' ? work.headlineEn : work.headlineBn;
  return work.title?.trim() || own?.trim() || other?.trim() || null;
}

export interface SuggestReason {
  key: string;
  values: Record<string, number | string>;
}

/** Why a page is offered: one number from the record, worded for the area it covers. */
export function reasonOf(s: Suggestion, area: SuggestArea): SuggestReason {
  switch (s.kind) {
    case 'place':
      return { key: 'now.suggest.why.place', values: { n: s.nWorks } };
    case 'office':
      return { key: `now.suggest.why.office.${area}`, values: { n: s.nWorks } };
    case 'firm':
      return { key: `now.suggest.why.firm.${area}`, values: { n: s.nContracts } };
    case 'work':
      return { key: `now.suggest.why.work.${s.valueKind ?? 'value'}`, values: { taka: s.valueTaka } };
  }
}
