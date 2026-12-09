// A place's name as it is written in a sentence: "কাপাসিয়া উপজেলা", "কাপাসিয়া উপজেলার" (of),
// "কাপাসিয়া উপজেলায়" (in). `pub.place.name_bn` holds the bare name for divisions, districts,
// upazilas and unions ("কাপাসিয়া") and the full name for city corporations and pourashavas
// ("আমতলী পৌরসভা"), so the tier word is added only where it is missing.

import { placeTierLabel, type AnyPlaceTier } from './glossary';
import type { Lang } from './lang';

export interface NamedPlace {
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
}

/** plain "কাপাসিয়া উপজেলা" · of "কাপাসিয়া উপজেলার" · in "কাপাসিয়া উপজেলায়". English is the same in every form. */
export type PlaceNameForm = 'plain' | 'of' | 'in';

// Bangla vowel signs and independent vowels: a word ending in one of these takes ‑র / ‑য়,
// a word ending in a consonant takes ‑এর / ‑এ (জেলার, উপজেলায়; বিভাগের, ইউনিয়নে).
const VOWEL_END = /[া-ৌঅ-ঔৗ]$/u;
const LATIN = /[A-Za-z]/;

/** Adds the Bangla "of" (-র / -এর) or "in" (-য় / -এ) ending to the last word. */
export function bnInflect(word: string, form: PlaceNameForm): string {
  if (form === 'plain' || word === '') return word;
  // A name with no Bangla spelling (67 unions are Latin in every source) cannot take a Bangla ending.
  if (LATIN.test(word.slice(-1))) return form === 'of' ? `${word}-এর` : `${word}-এ`;
  const vowel = VOWEL_END.test(word);
  if (form === 'of') return vowel ? `${word}র` : `${word}ের`;
  return vowel ? `${word}য়` : `${word}ে`;
}

const TIER_IN_NAME: Partial<Record<AnyPlaceTier, true>> = { city_corporation: true, pourashava: true };

// 30 unions are named "Dewanganj Union" in the source (beside a Dewanganj pourashava or upazila),
// some "কসবা ইউনিয়ন": the tier word is not added twice (review round 4: "Dewanganj Union Union").
function withTier(name: string, word: string): string {
  return name.toLowerCase().endsWith(` ${word.toLowerCase()}`) ? name : `${name} ${word}`;
}

function englishName(place: NamedPlace): string {
  if (place.tier === 'national' || TIER_IN_NAME[place.tier]) return place.nameEn;
  return withTier(place.nameEn, placeTierLabel(place.tier, 'en'));
}

function banglaName(place: NamedPlace): string {
  if (place.tier === 'national' || TIER_IN_NAME[place.tier]) return place.nameBn;
  return withTier(place.nameBn, placeTierLabel(place.tier, 'bn'));
}

/** The place's name with its tier word, in the form a sentence needs. */
export function placeName(place: NamedPlace, lang: Lang, form: PlaceNameForm = 'plain'): string {
  if (lang === 'en') return englishName(place);
  return bnInflect(banglaName(place), form);
}

/** Just the name, as on a map label or a breadcrumb crumb: "কাপাসিয়া", "Kapasia". */
export function placeShortName(place: Pick<NamedPlace, 'nameBn' | 'nameEn'>, lang: Lang): string {
  return lang === 'bn' ? place.nameBn : place.nameEn;
}

/** A crumb in a place trail: the bare name, except a division, which shares its name with a district ("ঢাকা বিভাগ"). */
export function placeCrumbName(place: NamedPlace, lang: Lang): string {
  return place.tier === 'division' ? placeName(place, lang) : placeShortName(place, lang);
}
