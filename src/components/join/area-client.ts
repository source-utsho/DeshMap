// The area step's rules in the browser (network step 2, B15; card C7). Pure, so the step itself only
// draws. The server decides in the end (setArea in src/lib/auth/area.ts, server-only): this list is
// its AREA_TIERS again, kept equal by area-client.test.ts, so the step never offers a place the
// server would refuse with `not_a_place`.

import { placeName, type Lang } from '@/lib/i18n';
import type { AnyPlaceTier } from '@/lib/i18n/glossary';
import type { LastPlace } from '@/lib/map/last-place';
import type { PlaceResult, SearchResponse } from '@/lib/search/types';
import { lineFor, type Line, type Problem } from './join-client';

/** What an area can be (B15): a district, upazila, union, city corporation or municipality. */
export const AREA_CHOICE_TIERS = ['district', 'upazila', 'union', 'city_corporation', 'pourashava'] as const;
export type AreaChoiceTier = (typeof AREA_CHOICE_TIERS)[number];

/** A place the step can show and send. */
export interface AreaChoice {
  placeId: string;
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
}

/** A place to tap in the chooser and after "Where I am now": one look for both. */
export const PLACE_BUTTON =
  'pressable tap flex min-h-12 w-full items-center gap-3 rounded-card border px-4 py-2.5 text-left text-fg disabled:pointer-events-none disabled:opacity-60';

/** Results shown under the search box: a phone screen's worth. */
const MAX_RESULTS = 8;

export function isAreaChoice(tier: unknown): tier is AreaChoiceTier {
  return typeof tier === 'string' && (AREA_CHOICE_TIERS as readonly string[]).includes(tier);
}

/**
 * The place offered first: the one the map shows (HomeShell keeps it in `deshmap.lastPlace` on every
 * change), when it can be an area. A division or the whole country is too wide to be one.
 */
export function offeredPlace(last: LastPlace | null): AreaChoice | null {
  if (!last || !isAreaChoice(last.tier) || (!last.nameBn && !last.nameEn)) return null;
  return { placeId: last.placeId, tier: last.tier, nameBn: last.nameBn, nameEn: last.nameEn };
}

/** The search answer's places that can be an area: places first, then near spellings, each once. */
export function areaResults(data: SearchResponse | null): PlaceResult[] {
  if (!data) return [];
  const seen = new Set<string>();
  const out: PlaceResult[] = [];
  for (const place of [...data.places, ...(data.suggestions ?? [])]) {
    if (!isAreaChoice(place.tier) || seen.has(place.placeId)) continue;
    seen.add(place.placeId);
    out.push(place);
    if (out.length === MAX_RESULTS) break;
  }
  return out;
}

/**
 * What Enter in the search box chooses: the first result, only when the list on screen answers the
 * text now in the box. While a newer request runs (or failed) the list is the last text's answer,
 * kept so it does not blink, and Enter would choose a place the person did not ask for.
 */
export function enterChoice<T>(state: { status: 'idle' | 'loading' | 'done' | 'error' }, results: readonly T[]): T | null {
  return state.status === 'done' ? (results[0] ?? null) : null;
}

/** Where a result lies, so two places of one name can be told apart: "কাপাসিয়া উপজেলা, গাজীপুর". */
export function areaLine(place: PlaceResult, lang: Lang): string {
  if (!place.parent) return '';
  const parent = placeName(place.parent, lang);
  return place.district ? `${parent}, ${lang === 'bn' ? place.district.nameBn : place.district.nameEn}` : parent;
}

/** The line an answer of POST /api/auth/area shows; the answers every step can get read as there. */
export function areaProblemLine(problem: Problem, lang: Lang): Line {
  if (problem.type === 'not_a_place') return { key: 'join.area.not.place' };
  if (problem.type === 'blocked') return { key: 'join.area.blocked' };
  if (problem.type === 'signed_out') return { key: 'join.area.signed.out' };
  return lineFor('finish', problem, 'email', lang);
}

/**
 * The line of the passkey offer when adding did not work: the person closed the phone's prompt
 * (NotAllowedError, AbortError), or an answer of the register addresses.
 */
export function offerProblemLine(problem: Problem, lang: Lang): Line {
  if (problem.type === 'cancelled') return { key: 'join.offer.cancelled' };
  return lineFor('finish', problem, 'email', lang);
}

/** The browser's error from startRegistration as an answer: closing the prompt is not a fault. */
export function registrationProblem(error: unknown): Problem {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') return { type: 'cancelled' };
  // This phone already holds a passkey of this account (excludeCredentials): there is nothing to add.
  if (name === 'InvalidStateError') return { type: 'already_registered' };
  return { type: 'try_again' };
}

/**
 * The words for an area after the area step: a chosen area ("Your area is …"), or, with `here`,
 * where the member is now ("Keep my area where I am" on), in the switch's own words, never "your
 * area" (C18 item 2). Whether it is followed may be unknown for `here` (null).
 */
export function areaOfferKey(area: { followed: boolean | null; here?: boolean }) {
  if (area.here) return area.followed === false ? 'join.here.place.full' : area.followed ? 'join.here.place' : 'join.here.now';
  return area.followed ? 'join.offer.area' : 'join.offer.area.full';
}

/** The same words for the place "here now" in the area step's card (C18 item 2). */
export function hereKey(followed: boolean | null) {
  return areaOfferKey({ followed, here: true });
}
