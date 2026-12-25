// What a work's story shows, decided apart from how it is drawn (docs/DESIGN.md "Stories"). Pure,
// unit-tested (story-facts.test.ts). The money follows the work page's rules (src/app/w/[recordId]):
// the contract when there is one, compared with the estimate only where the two are comparable;
// an amount printed only in another currency is said as printed, never converted.

import { printedAmount } from '@/components/work/fields';
import { mapCaption, unplacedSentence, type CaptionDrawing, type ProjectPlaceSource, type UnplacedReason } from '@/components/work/minimap';
import { estimateComparable } from '@/components/work/story';
import type { AboutMark } from '@/lib/data/about';
import type { WorkFull } from '@/lib/data/works';
import type { PlaceRef } from '@/lib/data/types';
import { placeName, type Lang, type Translator } from '@/lib/i18n';
import { estimateDifference, toNumber } from '@/lib/indicators';
import { aboutListKeys } from '@/lib/loc/about';
import { aboutName } from '@/lib/loc/how';

export const STORY_PARTS = ['what', 'money', 'timeline', 'who', 'photos', 'where'] as const;
export type StoryPart = (typeof STORY_PARTS)[number];

/** The parts of a story in order; photos only when people's approved photos exist. */
export function storyParts(hasPhotos: boolean): StoryPart[] {
  return STORY_PARTS.filter((p) => p !== 'photos' || hasPhotos);
}

export interface StoryMoney {
  /** The contract's amount in taka, when signed. */
  contract: number | null;
  /** The estimate (or allocation) shown beside it. */
  estimate: number | null;
  /** With no contract: the work's own value and what it is. */
  value: number | null;
  valueKind: WorkFull['card']['valueKind'];
  /** An award printed only in another currency (World Bank, AIIB, IsDB, BPPA), as printed. */
  printed: { amount: number; currency: string } | null;
  /** An award whose amount is only in its letter (BPPA notices). */
  inLetter: boolean;
  /** Contract against estimate as a share (−0.1 = 10% below), only where comparable. */
  difference: number | null;
  /** How many contracts the amount adds up (more than one: said so). */
  contracts: number;
}

export function storyMoney(work: Pick<WorkFull, 'contractTaka' | 'estimateTaka' | 'records' | 'card' | 'counts'>): StoryMoney {
  const contract = toNumber(work.contractTaka);
  const estimate = toNumber(work.estimateTaka);
  const printed = work.records.map((r) => printedAmount(r)).find((v) => v !== null) ?? null;
  const inLetter = work.records.some((r) => r.kind === 'bppa_noa' && toNumber(r.detail.letter_value_as_read) !== null);
  const difference = contract !== null && estimateComparable(work) ? estimateDifference(estimate, contract) : null;
  return {
    contract,
    estimate: contract !== null ? estimate : null,
    value: contract === null ? toNumber(work.card.valueTaka) : null,
    valueKind: work.card.valueKind,
    printed: contract === null && toNumber(work.card.valueTaka) === null ? printed : null,
    inLetter: contract === null && toNumber(work.card.valueTaka) === null && printed === null && inLetter,
    difference,
    contracts: work.counts.contracts,
  };
}

export interface WhereFacts {
  /** The small map's drawing, or null when there is no place DeshMap can draw. */
  drawing: CaptionDrawing | null;
  citizenPin: boolean;
  placeSource: ProjectPlaceSource | null;
  purchase: boolean;
  unplacedReason: UnplacedReason | null;
  officeDistrict: PlaceRef | null;
  /** The district as a project record prints it (minimap.ts printedDistrict). */
  printedDistrict: string | null;
  /** The place as the record writes it (minimap.ts writtenLocation). */
  writtenPlace: string | null;
  /** The work's places with the evidence that gave each (whereBasis). */
  places?: readonly BasisPlace[];
}

/** What whereBasis reads of a `work_place` row. */
export interface BasisPlace {
  precision: number;
  evidence: string | null;
  place: PlaceRef | null;
  roadCode: string | null;
}

type BasisKind = 'text' | 'officeText' | 'lot' | 'road' | 'roadNoCode' | 'office' | 'territory' | 'portal';

/**
 * How an area (P3-P5) was read, by the evidence code the build stored (the warehouse's reading
 * chain, build/work_location.py, and DeshMap's own in etl/build). Only codes whose plain meaning is
 * certain; a code left out (a region turned into districts, a union since made a pourashava, a road
 * name placed in the office's district) gets no line, and the map's caption still speaks.
 */
const BASIS_KIND: Readonly<Record<string, BasisKind>> = {
  // the record's own words name the place
  named_upazila: 'text',
  upazila_in_text: 'text',
  text_upazila: 'text',
  title_upazila: 'text',
  named_upazila_not_sadar: 'text',
  named_other_sadar: 'text',
  named_upazila_not_facility: 'text',
  union_name: 'text',
  text_union: 'text',
  text_pourashava: 'text',
  city_corporation: 'text',
  text_city_corporation: 'text',
  named_district: 'text',
  district_in_text: 'text',
  office_division_in_title: 'text', // "under Natore Road Division": the title gives the district
  text_district: 'text',
  project_title_upazila: 'text',
  project_title_district: 'text',
  project_district: 'text',
  relief_order_places: 'text',
  aid_project_districts: 'text',
  agency_list_upazila: 'text',
  // the office's own district, named in the text: nothing closer could be read
  office_district_in_text: 'officeText',
  // the e-GP notice's lot "Location" box
  lot_location: 'lot',
  lot_district: 'lot',
  // an LGED road ID whose first five digits are an upazila's code, the road not drawn (the build
  // keeps the ID only for a road it draws or checked: then it is said)
  road_code: 'road',
  // nothing read for the work: the place of the office that gave it
  office_upazila: 'office',
  office_thana: 'office',
  relief_office_upazila: 'office',
  relief_office_district: 'office',
  // nothing read for the work: where nearly all of its office's placed works are (learned)
  office_territory: 'territory',
  office_territory_district: 'territory',
  // a local council's own website (its address or listed code)
  portal_hostname: 'portal',
  portal_bbs_code: 'portal',
  portal_upazila: 'portal',
  portal_host_district: 'portal',
  portal_host_name_in_district: 'portal',
  portal_host_union_name: 'portal',
};

/**
 * How DeshMap knows the area a work is shown in, one plain sentence per way (X3 second check:
 * "how we know where" said where, not how, though the basis is stored). An office's place is said
 * to be the office's, never the work's. Areas only: pins and lines have their own words (howLines).
 */
export function whereBasis(places: readonly BasisPlace[], lang: Lang, t: Translator): string[] {
  // One sentence per way, naming every place read that way ("the record names A and B").
  const groups = new Map<string, { kind: BasisKind; code: string; places: PlaceRef[] }>();
  for (const p of places) {
    if (p.precision < 3 || !p.place || !p.evidence) continue;
    const read = BASIS_KIND[p.evidence];
    if (!read) continue;
    const kind: BasisKind = read === 'road' && !(p.roadCode && /^\d{9}$/.test(p.roadCode)) ? 'roadNoCode' : read;
    const key = `${kind}:${kind === 'road' ? p.roadCode : ''}`;
    const group = groups.get(key) ?? { kind, code: p.roadCode ?? '', places: [] };
    if (!group.places.some((q) => q.placeId === p.place!.placeId)) group.places.push(p.place);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ kind, code, places: named }) =>
    t(`story.where.basis.${kind}`, {
      place: nameList(named, lang, 'plain'),
      placeOf: nameList(named, lang, 'of'),
      placeIn: nameList(named, lang, 'in'),
      code,
    }),
  );
}

/** "A, B ও C" / "A, B and C", the case ending on the last name only (as Bangla says a list). */
function nameList(places: readonly PlaceRef[], lang: Lang, form: 'plain' | 'of' | 'in'): string {
  const names = places.map((p, i) => placeName(p, lang, i === places.length - 1 ? form : 'plain'));
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} ${lang === 'bn' ? 'ও' : 'and'} ${names[names.length - 1]}`;
}

/**
 * The story's "how we know where" when no particular way of knowing applies (most e-GP works at
 * union, upazila or district precision): the small map's own honest sentence ("The exact place has
 * not been published. It is somewhere in Shibganj upazila."), or, with nothing drawn, why not and
 * what the record writes. Never empty, so that part never ends on a blank screen (X3 check). First
 * how the area was read (whereBasis), when the evidence says so plainly.
 */
export function whereFallback(w: WhereFacts, lang: Lang, t: Translator): string[] {
  const basis = w.places ? whereBasis(w.places, lang, t) : [];
  if (w.drawing) return [...basis, mapCaption(w.drawing, lang, t, { citizenPin: w.citizenPin, placeSource: w.placeSource, purchase: w.purchase })];
  const out = [...basis, unplacedSentence(w, lang, t)];
  if (w.printedDistrict) out.push(t('work.map.unplaced.printedDistrict', { text: w.printedDistrict }));
  if (w.writtenPlace) out.push(t('work.map.unplaced.written', { text: w.writtenPlace }));
  return out;
}

/** The place line of a work with "about here" markers, in its parts, and the credits its lists ask for. */
export interface AboutPlaceFacts {
  /** "About here, not exact". */
  notExact: string;
  /** Each institution by its list's own name for it, with the list: "Kapasia High School (NSDI)". */
  at: string[];
  /** "Not checked on the ground". */
  notChecked: string;
  /** Once per list. */
  credits: string[];
}

/**
 * What the map's preview and the story say of a work with markers (docs/specs/about-here/SPEC.md §4);
 * null for a work without. Never a coordinate, a feature id or a reader's label.
 */
export function aboutPlaceFacts(marks: readonly Pick<AboutMark, 'list' | 'nameEn' | 'nameBn' | 'kind'>[], lang: Lang, t: Translator): AboutPlaceFacts | null {
  if (marks.length === 0) return null;
  return {
    notExact: t('loc.about.notExact'),
    at: [...new Set(marks.map((m) => `${aboutName(m, lang, t)} (${t(aboutListKeys(m.list)!.short)})`))],
    notChecked: t('loc.about.notChecked'),
    credits: aboutCredits(marks, t),
  };
}

/** The credit of each list that placed one of the markers, once. */
export function aboutCredits(marks: readonly Pick<AboutMark, 'list'>[], t: Translator): string[] {
  return [...new Set(marks.map((m) => t(aboutListKeys(m.list)!.credit)))];
}
