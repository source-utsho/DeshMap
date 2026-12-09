// The sentences search results say, in both languages: where a place is, a shortcut's title, a
// work's one line. Isomorphic and pure (the words come in as `t`), shared by the overlay and the
// /search page, and unit-tested for their Bangla grammar.

import type { WorkCardData } from '../data/types';
import { formatTaka } from '../format';
import { bnInflect, placeName, stageLabel, workTypeLabel, type Lang } from '../i18n';
import type { Translator } from '../i18n/core';
import type { IntentResult, PlaceResult } from './types';

/** Where a place is and how busy: "কাপাসিয়া উপজেলা, গাজীপুর · ৩,০১২টি কাজ · ১২টি খোলা টেন্ডার". */
export function placeLine(place: PlaceResult, lang: Lang, t: Translator): string {
  const parts: string[] = [];
  if (place.parent && place.tier !== 'division') {
    const parent = placeName(place.parent, lang);
    parts.push(place.district ? `${parent}, ${lang === 'bn' ? place.district.nameBn : place.district.nameEn}` : parent);
  }
  if (place.nWorks) parts.push(t('common.count.works', { n: place.nWorks }));
  if (place.nTenderOpen) parts.push(t('search.place.openTenders', { n: place.nTenderOpen }));
  return parts.join(' · ');
}

/** "রাস্তার", "বিদ্যুতের": a Bangla type label in the "of" form (ৎ becomes ত before an ending). */
export function bnTypeOf(label: string): string {
  return bnInflect(label.endsWith('ৎ') ? `${label.slice(0, -1)}ত` : label, 'of');
}

/** "কাপাসিয়া উপজেলায় রাস্তার কাজ" / "Road works in Kapasia Upazila"; "Open tenders in Bangladesh". */
export function intentText(intent: IntentResult, lang: Lang, t: Translator): string {
  // "কাপাসিয়া উপজেলায়", "বাংলাদেশে" / "Kapasia Upazila", "Bangladesh" (the English messages say "in").
  const where = placeName(intent.place, lang, 'in');
  const label = intent.type ? workTypeLabel(intent.type, lang) : null;
  // In English the type word starts some sentences and sits inside others.
  const type = (first: boolean) => (label === null ? '' : lang === 'bn' ? bnTypeOf(label) : first ? label : label.charAt(0).toLowerCase() + label.slice(1));
  switch (intent.stage) {
    case 'tender_open':
      return label ? t('search.intent.openType', { place: where, type: type(false) }) : t('search.intent.open', { place: where });
    case 'under_way':
      return label ? t('search.intent.underWayType', { place: where, type: type(true) }) : t('search.intent.underWay', { place: where });
    case 'completed':
      return label ? t('search.intent.completedType', { place: where, type: type(false) }) : t('search.intent.completed', { place: where });
    default:
      return t('search.intent.works', { place: where, type: type(true) });
  }
}

/** The one line of a work under its headline: stage · value · where. */
export function workMeta(work: WorkCardData, lang: Lang): string {
  const parts = [stageLabel(work.stage, lang)];
  if (work.valueTaka) parts.push(formatTaka(work.valueTaka, lang));
  if (work.place) parts.push(placeName(work.place, lang));
  return parts.join(' · ');
}
