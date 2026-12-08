// The fixed vocabulary of the product: stages, location precision, work types, indicators, place
// tiers. Kept as data (not dictionary keys) because code switches on these values and every one of
// them must have a label in both languages.

import type { Lang } from './lang';

type Labels = Record<Lang, string>;

/* ───────────── stages (docs/SPEC.md "The model", docs/DESIGN.md "Colour") ───────────── */

export const STAGES = ['planned', 'tender_open', 'tender_closed', 'under_way', 'completed', 'cancelled'] as const;
export type Stage = (typeof STAGES)[number];

/** What a chip can show: a stage, or the overdue mark that replaces it where true. */
export const STAGE_KEYS = ['planned', 'tender_open', 'tender_closed', 'under_way', 'completed', 'overdue', 'cancelled'] as const;
export type StageKey = (typeof STAGE_KEYS)[number];

const STAGE_LABELS: Record<StageKey, Labels> = {
  planned: { bn: 'পরিকল্পনায়', en: 'Planned' },
  tender_open: { bn: 'টেন্ডার খোলা', en: 'Tender open' },
  tender_closed: { bn: 'টেন্ডার বন্ধ', en: 'Tender closed' },
  under_way: { bn: 'কাজ চলছে', en: 'Under way' },
  completed: { bn: 'কাজ শেষ', en: 'Completed' },
  overdue: { bn: 'সময় পেরিয়েছে', en: 'Overdue' },
  cancelled: { bn: 'বাতিল', en: 'Cancelled' },
};

export function isStageKey(value: unknown): value is StageKey {
  return typeof value === 'string' && (STAGE_KEYS as readonly string[]).includes(value);
}

export function stageLabel(stage: StageKey, lang: Lang): string {
  return STAGE_LABELS[stage][lang];
}

/** The chip to show for a work: overdue wins over the stage it is stuck in, but never over a final stage. */
export function displayStage(stage: Stage, overdue: boolean): StageKey {
  if (overdue && stage !== 'completed' && stage !== 'cancelled') return 'overdue';
  return stage;
}

/* ───────────── location precision (docs/DATA.md §5 — badge texts are exact) ───────────── */

export const PRECISIONS = [1, 2, 3, 4, 5, 6] as const;
export type Precision = (typeof PRECISIONS)[number];

export type PrecisionShape = 'pin' | 'line' | 'area' | 'none';

const PRECISION_BADGES: Record<Precision, Labels & { shape: PrecisionShape }> = {
  1: { bn: 'সঠিক স্থান', en: 'Exact place', shape: 'pin' },
  2: { bn: 'এই রাস্তায়', en: 'On this road', shape: 'line' },
  3: { bn: 'এই ইউনিয়নের কোথাও', en: 'Somewhere in this union', shape: 'area' },
  4: { bn: 'এই উপজেলার কোথাও', en: 'Somewhere in this upazila', shape: 'area' },
  5: { bn: 'এই জেলার কোথাও', en: 'Somewhere in this district', shape: 'area' },
  6: { bn: 'স্থান জানা নেই', en: 'Place not stated', shape: 'none' },
};

export function isPrecision(value: unknown): value is Precision {
  return typeof value === 'number' && (PRECISIONS as readonly number[]).includes(value);
}

export function precisionBadge(precision: Precision, lang: Lang): string {
  return PRECISION_BADGES[precision][lang];
}

/** How the precision is drawn. Only 'pin' and 'line' may ever put a mark on the map (CLAUDE.md "Location honesty"). */
export function precisionShape(precision: Precision): PrecisionShape {
  return PRECISION_BADGES[precision].shape;
}

/* ───────────── work types (docs/DATA.md §4) ───────────── */

export const WORK_TYPES = [
  'road',
  'bridge_culvert',
  'building_education',
  'building_health',
  'building_other',
  'water_sanitation',
  'irrigation_embankment',
  'electricity',
  'market_ghat',
  'religious_community',
  'vehicles_equipment',
  'medical_supplies',
  'it_office_supplies',
  'food_relief',
  'repair_maintenance',
  'consultancy_services',
  'other',
] as const;
export type WorkType = (typeof WORK_TYPES)[number];

const WORK_TYPE_LABELS: Record<WorkType, Labels> = {
  road: { bn: 'রাস্তা', en: 'Road' },
  bridge_culvert: { bn: 'সেতু ও কালভার্ট', en: 'Bridge or culvert' },
  building_education: { bn: 'স্কুল-কলেজের ভবন', en: 'School or college building' },
  building_health: { bn: 'হাসপাতাল ও স্বাস্থ্য ভবন', en: 'Hospital or health building' },
  building_other: { bn: 'অন্যান্য ভবন', en: 'Other building' },
  water_sanitation: { bn: 'পানি ও পয়ঃনিষ্কাশন', en: 'Water and sanitation' },
  irrigation_embankment: { bn: 'সেচ ও বাঁধ', en: 'Irrigation and embankment' },
  electricity: { bn: 'বিদ্যুৎ', en: 'Electricity' },
  market_ghat: { bn: 'হাট-বাজার ও ঘাট', en: 'Market or ghat' },
  religious_community: { bn: 'ধর্মীয় ও সামাজিক স্থাপনা', en: 'Religious or community place' },
  vehicles_equipment: { bn: 'যানবাহন ও যন্ত্রপাতি', en: 'Vehicles and equipment' },
  medical_supplies: { bn: 'ওষুধ ও চিকিৎসা সামগ্রী', en: 'Medicine and medical supplies' },
  it_office_supplies: { bn: 'কম্পিউটার ও অফিস সামগ্রী', en: 'Computers and office supplies' },
  food_relief: { bn: 'খাদ্য ও ত্রাণ', en: 'Food and relief' },
  repair_maintenance: { bn: 'মেরামত ও রক্ষণাবেক্ষণ', en: 'Repair and maintenance' },
  consultancy_services: { bn: 'পরামর্শ ও সেবা', en: 'Consultancy and services' },
  other: { bn: 'অন্যান্য', en: 'Other' },
};

export function isWorkType(value: unknown): value is WorkType {
  return typeof value === 'string' && (WORK_TYPES as readonly string[]).includes(value);
}

export function workTypeLabel(type: WorkType, lang: Lang): string {
  return WORK_TYPE_LABELS[type][lang];
}

/* ───────────── indicators (docs/SPEC.md §7 — neutral, never an accusation) ───────────── */

export const INDICATOR_CODES = ['single_bidder', 'overdue', 'far_from_estimate', 'dominant_firm'] as const;
export type IndicatorCode = (typeof INDICATOR_CODES)[number];

const INDICATOR_LABELS: Record<IndicatorCode, { name: Labels; rule: Labels }> = {
  single_bidder: {
    name: { bn: 'একটিই দর জমা পড়েছে', en: 'Only one bid was received' },
    rule: {
      bn: 'টেন্ডারে মোট কয়টি দর জমা পড়েছে তা সরকারি পাতায় লেখা থাকে। সংখ্যাটি ১ হলে এই তথ্যটি দেখানো হয়।',
      en: 'The official page states how many bids a tender received. This note appears when that number is 1.',
    },
  },
  overdue: {
    name: { bn: 'শেষ হওয়ার তারিখ পেরিয়েছে', en: 'Past its planned finish date' },
    rule: {
      bn: 'চুক্তিতে লেখা শেষ হওয়ার তারিখ পার হয়েছে, কিন্তু সরকারি পাতায় কাজটি এখনো শেষ দেখানো হয়নি।',
      en: 'The planned completion date in the contract has passed and the official page does not yet show the work as completed.',
    },
  },
  far_from_estimate: {
    name: { bn: 'আনুমানিক খরচ থেকে অনেক আলাদা', en: 'Far from the estimated cost' },
    rule: {
      bn: 'চুক্তির মূল্য পরিকল্পনার আনুমানিক খরচের চেয়ে ২০%-এর বেশি কম বা বেশি হলে এই তথ্যটি দেখানো হয়।',
      en: 'This note appears when the contract value is more than 20% above or below the estimate in the plan.',
    },
  },
  dominant_firm: {
    name: { bn: 'এক প্রতিষ্ঠান অর্ধেকের বেশি কাজ পেয়েছে', en: 'One firm holds more than half' },
    rule: {
      bn: 'একটি অর্থবছরে এই অফিসের মোট চুক্তিমূল্যের অর্ধেকের বেশি একটি প্রতিষ্ঠান পেলে (কমপক্ষে ৫টি চুক্তি থাকলে) এই তথ্যটি দেখানো হয়।',
      en: 'This note appears when one firm holds more than half of this office’s contract value in a fiscal year (with at least 5 contracts).',
    },
  },
};

export function isIndicatorCode(value: unknown): value is IndicatorCode {
  return typeof value === 'string' && (INDICATOR_CODES as readonly string[]).includes(value);
}

export function indicatorName(code: IndicatorCode, lang: Lang): string {
  return INDICATOR_LABELS[code].name[lang];
}

/** The plain statement of the rule, shown under "how this is worked out". */
export function indicatorRule(code: IndicatorCode, lang: Lang): string {
  return INDICATOR_LABELS[code].rule[lang];
}

/* ───────────── place tiers (docs/DATA.md §3 pub.place.tier) ───────────── */

export const PLACE_TIERS = ['division', 'district', 'upazila', 'city_corporation', 'pourashava', 'union'] as const;
export type PlaceTier = (typeof PLACE_TIERS)[number];

const PLACE_TIER_LABELS: Record<PlaceTier, Labels> = {
  division: { bn: 'বিভাগ', en: 'Division' },
  district: { bn: 'জেলা', en: 'District' },
  upazila: { bn: 'উপজেলা', en: 'Upazila' },
  city_corporation: { bn: 'সিটি কর্পোরেশন', en: 'City corporation' },
  pourashava: { bn: 'পৌরসভা', en: 'Pourashava' },
  union: { bn: 'ইউনিয়ন', en: 'Union' },
};

export function placeTierLabel(tier: PlaceTier, lang: Lang): string {
  return PLACE_TIER_LABELS[tier][lang];
}

/* ───────────── value kinds (docs/DATA.md §3 pub.record.value_kind) ───────────── */

export const VALUE_KINDS = ['estimate', 'contract', 'allocation'] as const;
export type ValueKind = (typeof VALUE_KINDS)[number];
