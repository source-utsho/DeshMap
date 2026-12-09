// What a search returns: the same plain JSON for the /search page (server), /api/search and the
// overlay (browser). Names come in both languages; the page picks.

import type { WorkCardData } from '../data/types';
import type { AnyPlaceTier, StageKey, WorkType } from '../i18n/glossary';

export interface PlaceResult {
  placeId: string;
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
  slug: string;
  /** The spelling that matched, when it is not one of the names shown ("Comilla" for Cumilla). */
  matched: string | null;
  /** The place it lies in, and for a union or pourashava also its district: "কাপাসিয়া উপজেলা, গাজীপুর". */
  parent: { tier: AnyPlaceTier; nameBn: string; nameEn: string } | null;
  district: { nameBn: string; nameEn: string } | null;
  nWorks: number | null;
  nTenderOpen: number | null;
}

/** A shortcut to a place's feed with filters: "Road works in Kapasia upazila · 1,042". */
export interface IntentResult {
  /** The place; the country when no place was named. */
  place: { placeId: string; tier: AnyPlaceTier; nameBn: string; nameEn: string; slug: string };
  type: WorkType | null;
  stage: StageKey | null;
  /** Works in that feed (all years), when known. */
  n: number | null;
  href: string;
}

export interface NamedResult {
  id: string;
  name: string;
  /** The firm's address, the office's organisation. */
  detail: string | null;
  /** Contracts (firm) or works (office). */
  n: number;
}

/** A record id or tender number the query names. */
export interface ExactResult {
  via: 'record' | 'tender';
  /** What was typed, cleaned: "T-1048576" or "1048576". */
  id: string;
  /** Follow at once (a record id, a tender number of 5+ digits), or only offer it first. */
  go: boolean;
  work: WorkCardData;
}

export interface WorksTotal {
  /** Works matched (at most the cap). */
  n: number;
  /** True when there are more than `n`. */
  more: boolean;
}

export interface SearchResponse {
  /** The query as searched. */
  q: string;
  /** The words to mark in the results (highlight.ts). */
  words: string[];
  exact: ExactResult | null;
  intent: IntentResult | null;
  places: PlaceResult[];
  works: WorkCardData[];
  /** Null when every word is so common that the matches were not counted. */
  worksTotal: WorksTotal | null;
  firms: NamedResult[];
  offices: NamedResult[];
  /** Places that are spelled like the query, when nothing else matched ("gazipor" → Gazipur). */
  suggestions: PlaceResult[];
}

export type SearchKind = 'place' | 'work' | 'firm' | 'office';

export function isEmptyResponse(r: SearchResponse): boolean {
  return !r.exact && !r.intent && r.places.length === 0 && r.works.length === 0 && r.firms.length === 0 && r.offices.length === 0;
}
