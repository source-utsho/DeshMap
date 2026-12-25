// The fixed vocabulary of the product: stages, location precision, work types, indicators, place
// tiers. Kept as data (not dictionary keys) because code switches on these values and every one of
// them must have a label in both languages.

import type { Lang } from './lang';

type Labels = Record<Lang, string>;

/* ───────────── stages (docs/SPEC.md "The model", docs/DESIGN.md "Colour") ───────────── */

export const STAGES = ['planned', 'tender_open', 'tender_closed', 'under_way', 'completed', 'cancelled'] as const;
export type Stage = (typeof STAGES)[number];

/**
 * What a chip can show: a stage, or the mark that replaces it where true — overdue, or "completion
 * not published" for a work under way past its planned finish that no status source speaks for
 * (docs/DATA.md "Stage and overdue"). These are also the stages of a feed (`work_place.stage`).
 */
export const STAGE_KEYS = [
  'planned',
  'tender_open',
  'tender_closed',
  'under_way',
  'completed',
  'overdue',
  'completion_unpublished',
  'cancelled',
] as const;
export type StageKey = (typeof STAGE_KEYS)[number];

const STAGE_LABELS: Record<StageKey, Labels> = {
  planned: { bn: 'পরিকল্পনায়', en: 'Planned' },
  tender_open: { bn: 'টেন্ডার খোলা', en: 'Tender open' },
  tender_closed: { bn: 'টেন্ডার বন্ধ', en: 'Tender closed' },
  under_way: { bn: 'কাজ চলছে', en: 'Under way' },
  completed: { bn: 'কাজ শেষ', en: 'Completed' },
  overdue: { bn: 'সময় পেরিয়েছে', en: 'Overdue' },
  completion_unpublished: { bn: 'শেষের খবর প্রকাশিত নয়', en: 'Completion not published' },
  cancelled: { bn: 'বাতিল', en: 'Cancelled' },
};

export function isStageKey(value: unknown): value is StageKey {
  return typeof value === 'string' && (STAGE_KEYS as readonly string[]).includes(value);
}

export function stageLabel(stage: StageKey, lang: Lang): string {
  return STAGE_LABELS[stage][lang];
}

/**
 * A planned work whose plan is more than two fiscal years old and whose tender was never seen
 * (`work.plan_stale`, docs/DATA.md "Stage and overdue"): still planned on paper, but "Planned" alone
 * read as live (review round 1, 9 Dec 2026: 173,000 works).
 */
const STALE_PLAN_LABEL: Labels = { bn: 'পরিকল্পনায়, টেন্ডার দেখা যায়নি', en: 'Planned, no tender seen' };
/**
 * A council's line years old, or past its own end, whose status the council never published: no
 * tender is expected for it, and nothing says it is still to come (review round 2: 13,734 lines
 * from 1996-97 to 2023-24 read as live "Planned").
 */
const STALE_COUNCIL_LABEL: Labels = { bn: 'পরিকল্পনায় ছিল, পরে খবর নেই', en: 'Planned, no later news' };

/** The chip's words: the stage, or for a stale plan what is true of it. */
export function stageChipLabel(stage: StageKey, lang: Lang, planStale: boolean | 'council' = false): string {
  if (stage !== 'planned' || !planStale) return stageLabel(stage, lang);
  return (planStale === 'council' ? STALE_COUNCIL_LABEL : STALE_PLAN_LABEL)[lang];
}

/** The chip to show for a work: overdue wins over the stage it is stuck in, but never over a final stage. */
export function displayStage(stage: Stage, overdue: boolean): StageKey {
  if (overdue && stage !== 'completed' && stage !== 'cancelled') return 'overdue';
  return stage;
}

export interface StageFacts {
  stage: Stage;
  overdue: boolean | null;
  /** A status source says something current about the work (`work.status_published`). */
  statusPublished: boolean | null;
  /** "2026-06-30" */
  plannedCompletion: string | null;
  /** A council's work (anchor `L-…`): its "under way" with no date at all is "completion not published". */
  council?: boolean;
}

/**
 * The chip for a work from its own columns — the same rule as `etl.feed_stage`, which fills
 * `work_place.stage` at build time: overdue first; then a work under way whose planned finish has
 * passed while no status source says anything current about it is "completion not published",
 * because nothing published says it is still under way. `today` is the Dhaka date, "YYYY-MM-DD".
 */
export function feedStage(work: StageFacts, today: string): StageKey {
  if (work.overdue) return displayStage(work.stage, true);
  if (work.stage !== 'under_way' || work.statusPublished) return work.stage;
  // A council's "বাস্তবায়নাধীন" printed with no usable date, and nothing current since: the council
  // said so once, undated (review round 3: 1,088 lines, some from FY 2008-09, read live "under way").
  if (work.plannedCompletion === null) return work.council ? 'completion_unpublished' : work.stage;
  return work.plannedCompletion < today ? 'completion_unpublished' : work.stage;
}

/** True for the keys that are themselves stages of a work (not overdue or completion_unpublished). */
export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value);
}

/**
 * What the key date on a card means, by the chip it carries (docs/SPEC.md §2 "key date").
 * `past` picks the wording for a date already gone ("was due to finish").
 */
const STAGE_DATE_LABELS: Record<StageKey, { future: Labels; past: Labels }> = {
  planned: { future: { bn: 'টেন্ডার আসার কথা', en: 'Tender expected' }, past: { bn: 'টেন্ডার আসার কথা ছিল', en: 'Tender was expected' } },
  tender_open: { future: { bn: 'বন্ধ হবে', en: 'Closes' }, past: { bn: 'বন্ধ হয়েছে', en: 'Closed' } },
  tender_closed: { future: { bn: 'বন্ধ হবে', en: 'Closes' }, past: { bn: 'টেন্ডার বন্ধ হয়েছে', en: 'Tender closed' } },
  under_way: { future: { bn: 'শেষ হওয়ার কথা', en: 'Due to finish' }, past: { bn: 'শেষ হওয়ার কথা ছিল', en: 'Was due to finish' } },
  overdue: { future: { bn: 'শেষ হওয়ার কথা', en: 'Due to finish' }, past: { bn: 'শেষ হওয়ার কথা ছিল', en: 'Was due to finish' } },
  completion_unpublished: {
    future: { bn: 'শেষ হওয়ার কথা', en: 'Due to finish' },
    past: { bn: 'শেষ হওয়ার কথা ছিল', en: 'Was due to finish' },
  },
  completed: { future: { bn: 'শেষ হয়েছে', en: 'Finished' }, past: { bn: 'শেষ হয়েছে', en: 'Finished' } },
  cancelled: { future: { bn: 'বাতিল', en: 'Cancelled' }, past: { bn: 'বাতিল হয়েছে', en: 'Cancelled' } },
};

/** A council's (portal) work has no tender: its planned date is when the work was to start. */
const COUNCIL_START_LABELS = { future: { bn: 'কাজ শুরুর কথা', en: 'Work to start' }, past: { bn: 'কাজ শুরুর কথা ছিল', en: 'Work was to start' } } satisfies {
  future: Labels;
  past: Labels;
};

/**
 * Whether a work "under way" with no completion date at all is "completion not published": a
 * council's line, and (round 2, R1) a contract published outside e-GP - World Bank, AIIB, IsDB,
 * BPPA - whose source never says more. The same rule as etl.undated_unpublished.
 */
export function undatedIsUnpublished(recordId: string | null | undefined): boolean {
  return typeof recordId === 'string' && /^(L|WN|WC|B|BN|MC|MN)-/.test(recordId);
}

/** Whether a work's own address is a council's work (portal record, `L-…`): no tender, no contract. */
export function isCouncilWorkId(recordId: string | null | undefined): boolean {
  return typeof recordId === 'string' && recordId.startsWith('L-');
}

/** An approval's or an allocation order's date: when it was approved or ordered (no tender is expected). */
const APPROVAL_LABELS = { future: { bn: 'অনুমোদন', en: 'Approved' }, past: { bn: 'অনুমোদন হয়েছে', en: 'Approved' } } satisfies {
  future: Labels;
  past: Labels;
};
const ORDER_LABELS = { future: { bn: 'আদেশের তারিখ', en: 'Ordered' }, past: { bn: 'আদেশ দেওয়া হয়েছে', en: 'Ordered' } } satisfies {
  future: Labels;
  past: Labels;
};

/**
 * What a planned work's date is, by its address: a council's line (`L-`) when the work was to
 * start, an ECNEC approval (`E-`) when it was approved, a relief allocation order or a relief
 * office's notice (`R-`, `DL-`) when it was ordered; else when the tender was expected. Independent
 * check of R1: an office's notice read "Tender was expected 18 September 2024", with no tender.
 */
export function planDateKind(recordId: string | null | undefined): 'council' | 'approval' | 'order' | null {
  if (typeof recordId !== 'string') return null;
  if (recordId.startsWith('L-')) return 'council';
  if (recordId.startsWith('E-')) return 'approval';
  if (/^(R|DL)-/.test(recordId)) return 'order';
  return null;
}

export function stageDateLabel(
  stage: StageKey,
  lang: Lang,
  past: boolean,
  options: { council?: boolean; recordId?: string | null } = {},
): string {
  const kind = 'recordId' in options ? planDateKind(options.recordId) : options.council ? 'council' : null;
  // Review round 1, 9 Dec 2026: a council work's start date was labelled "tender was expected".
  if (stage === 'planned' && kind === 'council') return COUNCIL_START_LABELS[past ? 'past' : 'future'][lang];
  if (stage === 'planned' && kind === 'approval') return APPROVAL_LABELS[past ? 'past' : 'future'][lang];
  if (stage === 'planned' && kind === 'order') return ORDER_LABELS[past ? 'past' : 'future'][lang];
  return STAGE_DATE_LABELS[stage][past ? 'past' : 'future'][lang];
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
  6: { bn: 'স্থান জানা নেই', en: 'Place not known', shape: 'none' },
};

export function isPrecision(value: unknown): value is Precision {
  return typeof value === 'number' && (PRECISIONS as readonly number[]).includes(value);
}

export function precisionBadge(precision: Precision, lang: Lang): string {
  return PRECISION_BADGES[precision][lang];
}

/**
 * How the precision is drawn. Only 'pin' and 'line' may ever put a work's pin or line on the map
 * (CLAUDE.md "Location honesty"). The "about here" marker is not a precision shape: the work keeps its
 * shaded place and this badge (docs/specs/about-here/SPEC.md).
 */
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
      bn: 'শেষ হওয়ার তারিখ পার হয়েছে — চুক্তির তারিখ, বা সরকারি অবস্থার পাতায় পরের কোনো তারিখ থাকলে সেটি — কিন্তু সেই পাতা কাজটিকে এখনো শেষ দেখায় না।',
      en: 'The date it was due to finish has passed — the contract’s date, or a later one on the official status page — and that page does not yet show the work as completed.',
    },
  },
  far_from_estimate: {
    name: { bn: 'আনুমানিক খরচ থেকে অনেক আলাদা', en: 'Far from the estimated cost' },
    rule: {
      bn: 'চুক্তির মূল্য পরিকল্পনার আনুমানিক খরচের চেয়ে ২০%-এর বেশি কম বা বেশি হলে এই তথ্যটি দেখানো হয়। একক-দরের, ভাড়ার বা কাঠামো চুক্তিতে, আর দুই বা ততোধিক টেন্ডারের চুক্তি যোগ করে নয়।',
      en: 'This note appears when the contract value is more than 20% above or below the estimate in the plan. Not for unit-rate, hire or framework contracts, nor for contracts of two or more tenders added up.',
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

/** Every tier of `pub.place`, the country included. */
export const ALL_PLACE_TIERS = ['national', ...PLACE_TIERS] as const;
export type AnyPlaceTier = (typeof ALL_PLACE_TIERS)[number];

export function isPlaceTier(value: unknown): value is AnyPlaceTier {
  return typeof value === 'string' && (ALL_PLACE_TIERS as readonly string[]).includes(value);
}

const PLACE_TIER_LABELS: Record<AnyPlaceTier, Labels> = {
  national: { bn: 'দেশ', en: 'Country' },
  division: { bn: 'বিভাগ', en: 'Division' },
  district: { bn: 'জেলা', en: 'District' },
  upazila: { bn: 'উপজেলা', en: 'Upazila' },
  city_corporation: { bn: 'সিটি কর্পোরেশন', en: 'City corporation' },
  pourashava: { bn: 'পৌরসভা', en: 'Pourashava' },
  union: { bn: 'ইউনিয়ন', en: 'Union' },
};

export function placeTierLabel(tier: AnyPlaceTier, lang: Lang): string {
  return PLACE_TIER_LABELS[tier][lang];
}

/* ───────────── value kinds (docs/DATA.md §3 pub.record.value_kind) ───────────── */

export const VALUE_KINDS = ['estimate', 'contract', 'allocation'] as const;
export type ValueKind = (typeof VALUE_KINDS)[number];

const VALUE_KIND_LABELS: Record<ValueKind, Labels> = {
  estimate: { bn: 'আনুমানিক খরচ', en: 'Estimated cost' },
  contract: { bn: 'চুক্তির মূল্য', en: 'Contract value' },
  allocation: { bn: 'বরাদ্দ', en: 'Allocation' },
};

export function isValueKind(value: unknown): value is ValueKind {
  return typeof value === 'string' && (VALUE_KINDS as readonly string[]).includes(value);
}

/** Says what an amount is: an estimate is not a contract. */
export function valueKindLabel(kind: ValueKind, lang: Lang): string {
  return VALUE_KIND_LABELS[kind][lang];
}

/* ───────────── record kinds (docs/DATA.md §3 pub.record.kind) ───────────── */

export const RECORD_KINDS = [
  'plan',
  'tender',
  'contract',
  'local_work',
  'project',
  // round 2, R1: the other warehouse sources (docs/DATA.md "Other sources (round 2, R1)")
  'adp_project',
  'ecnec_approval',
  'wb_award',
  'wb_contract',
  'bppa_award',
  'bppa_noa',
  'aiib_contract',
  'mdb_award',
  'aid_project',
  'relief_order',
  'relief_local',
  'agency_project',
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

/** Each kind names its source, so a reader always knows who published the record. */
const RECORD_KIND_LABELS: Record<RecordKind, Labels> = {
  plan: { bn: 'পরিকল্পনা', en: 'Plan' },
  tender: { bn: 'টেন্ডার', en: 'Tender' },
  contract: { bn: 'চুক্তি', en: 'Contract' },
  local_work: { bn: 'স্থানীয় পরিষদের কাজ', en: 'Local council work' },
  project: { bn: 'উন্নয়ন প্রকল্প', en: 'Development project' },
  adp_project: { bn: 'এডিপি বইয়ের প্রকল্প (পরিকল্পনা কমিশন)', en: 'ADP book project (Planning Commission)' },
  ecnec_approval: { bn: 'একনেকের অনুমোদন (পরিকল্পনা বিভাগ)', en: 'ECNEC approval (Planning Division)' },
  wb_award: { bn: 'বিশ্বব্যাংকের চুক্তি দেওয়ার নোটিশ', en: 'World Bank contract award notice' },
  wb_contract: { bn: 'বিশ্বব্যাংকের অর্থায়নে চুক্তি', en: 'World Bank-financed contract' },
  bppa_award: { bn: 'চুক্তির প্রতিবেদন (বিপিপিএ)', en: 'Contract award report (BPPA)' },
  bppa_noa: { bn: 'কার্যাদেশের নোটিশ (বিপিপিএ)', en: 'Award notice (BPPA)' },
  aiib_contract: { bn: 'এআইআইবির অর্থায়নে চুক্তি', en: 'AIIB-financed contract' },
  mdb_award: { bn: 'এআইআইবি / আইএসডিবির চুক্তি দেওয়ার নোটিশ', en: 'AIIB / IsDB contract award notice' },
  aid_project: { bn: 'বৈদেশিক সাহায্যের প্রকল্প (ইআরডি)', en: 'Foreign-aided project (ERD)' },
  relief_order: { bn: 'ত্রাণ বরাদ্দের আদেশ (দুর্যোগ ব্যবস্থাপনা অধিদপ্তর)', en: 'Relief allocation order (DDM)' },
  relief_local: { bn: 'জেলা ত্রাণ / উপজেলা প্রকল্প বাস্তবায়ন অফিসের নোটিশ', en: 'District relief / upazila PIO notice' },
  agency_project: { bn: 'সংস্থার প্রকল্প তালিকা', en: 'Agency project list' },
};

export function isRecordKind(value: unknown): value is RecordKind {
  return typeof value === 'string' && (RECORD_KINDS as readonly string[]).includes(value);
}

export function recordKindLabel(kind: RecordKind, lang: Lang): string {
  return RECORD_KIND_LABELS[kind][lang];
}

/* ───────────── languages: each named in itself, so it can be found by someone who cannot read the other ───────────── */

const LANG_NAMES: Labels = { bn: 'বাংলা', en: 'English' };
const LANG_SWITCH: Labels = { bn: 'ভাষা বদলান', en: 'Change language' };

/** "বাংলা" / "English", always in the language itself. */
export function languageName(lang: Lang): string {
  return LANG_NAMES[lang];
}

/** "Change language", in the given language. */
export function changeLanguageLabel(lang: Lang): string {
  return LANG_SWITCH[lang];
}

/* ───────────── words for components that render on both sides of the server/client line ─────────────
 * The message catalog is not sent to the browser whole (src/lib/i18n/messages), so a component that a
 * server page and a client list both render — Money, DateText, IndicatorNote, WorkCard — takes its
 * few fixed words from here. */

const UI_WORDS = {
  notPublished: { bn: 'প্রকাশিত নয়', en: 'Not published' },
  moneyNotPublished: { bn: 'টাকার অঙ্ক প্রকাশিত নয়', en: 'Amount not published' },
  dateNotPublished: { bn: 'তারিখ প্রকাশিত নয়', en: 'Date not published' },
  howWorkedOut: { bn: 'এটি কীভাবে হিসাব করা হয়', en: 'How this is worked out' },
  indicatorDisclaimer: {
    bn: 'এটি প্রকাশিত তথ্য থেকে পাওয়া একটি তথ্য, কোনো অনিয়মের প্রমাণ নয়।',
    en: 'This is a fact from published data, not a finding of wrongdoing.',
  },
  noTitle: { bn: 'শিরোনাম প্রকাশিত নয়', en: 'Title not published' },
  firm: { bn: 'প্রতিষ্ঠান', en: 'Firm' },
  office: { bn: 'অফিস', en: 'Office' },
  workType: { bn: 'কাজের ধরন', en: 'Type of work' },
  officialTitle: { bn: 'সরকারি শিরোনাম', en: 'Official title' },
} satisfies Record<string, Labels>;

export type UiWord = keyof typeof UI_WORDS;

export function uiWord(word: UiWord, lang: Lang): string {
  return UI_WORDS[word][lang];
}
