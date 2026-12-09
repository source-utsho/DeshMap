// The fact sheet: the only thing the model (or an agent session) sees when it writes a work's plain
// title and three-line explanation (docs/SPEC.md §13, docs/AI.md). Built from the published records
// of one work (getWork), it holds what, where, who buys, how much, the dates, the stage and the
// firm — each with the exact Bangla and English words and numbers the text may use, so that every
// number in the answer can be checked against it (./validate.ts).
//
// Its hash (`source_hash`) keys the text in app.ai_text: when a published fact changes, the hash
// changes and the old text is no longer shown. So the sheet holds facts only — nothing that moves on
// its own (no "synced at", no counts of an office's other works, no "days left").
// Bump FACT_SHEET_VERSION only when the facts a text relies on change: every stored text stops
// showing until it is written again.

import { createHash } from 'node:crypto';
import type { WorkFull, WorkRecord } from '../data/works';
import { dhakaParts, formatFiscalYear, formatNumber, formatTime, takaParts, toDigits } from '../format';
import {
  placeName,
  precisionBadge,
  stageLabel,
  valueKindLabel,
  workTypeLabel,
  type Lang,
  type Precision,
  type StageKey,
  type ValueKind,
  type WorkType,
} from '../i18n';
import { fundingWords, organizationBn } from './organizations';

export const FACT_SHEET_VERSION = 1;

export interface Bilingual {
  bn: string;
  en: string;
}

export interface FactMoney {
  kind: ValueKind;
  label: Bilingual;
  /** The amount as published, in taka ("62124000"). */
  taka: string;
  /** Rounded the way people say it: "৬.২ কোটি টাকা" / "Tk 6.2 crore". */
  about: Bilingual;
  /** Every taka: "৬,২১,২৪,০০০ টাকা" / "Tk 6,21,24,000". */
  exact: Bilingual;
}

export const FACT_DATE_KINDS = [
  'tender_expected',
  'tender_published',
  'tender_closes',
  'contract_signed',
  'planned_start',
  'planned_completion',
  'finished',
  'cancelled',
] as const;
export type FactDateKind = (typeof FACT_DATE_KINDS)[number];

export interface FactDate {
  kind: FactDateKind;
  label: Bilingual;
  /** ISO date in Dhaka, "2026-12-10". */
  date: string;
  /** "১০ ডিসেম্বর ২০২৬" / "10 December 2026". */
  text: Bilingual;
  /** Clock time in Dhaka when the source gives one: "বিকাল ৩:০০" / "3:00 pm". */
  time?: Bilingual;
}

export interface FactPlace extends Bilingual {
  /** The Bangla "in" form: "কাপাসিয়া উপজেলায়". */
  in_bn: string;
}

export interface FactSheet {
  v: number;
  record_id: string;
  stage: { key: StageKey } & Bilingual;
  what: {
    /** The title as published (English, or Bangla for council works). */
    title: string | null;
    title_lang: 'en' | 'bn';
    /** The published description, when it says more than the title. */
    description?: string;
    /** The record's own words for where the work is ("ward no 27"). */
    location_text?: string;
    type: { key: WorkType } & Bilingual;
    nature?: { key: string } & Bilingual;
  };
  where: {
    precision: { level: Precision } & Bilingual;
    /** The work's most precise places (at most three); empty when not placed. */
    places: FactPlace[];
    more_places?: number;
    upazila?: Bilingual;
    district?: Bilingual;
    division?: Bilingual;
    /** Only for a work that is not placed: the district of the office that buys it. */
    office_district?: Bilingual;
  };
  buyer: {
    organization?: { en: string; bn?: string };
    office?: string;
    /** Only when no organisation is published. */
    ministry?: string;
    funding?: { as_published: string; bn?: string; en?: string };
    development_partner?: string;
    project?: string;
  };
  money: FactMoney[];
  dates: FactDate[];
  firm?: string;
  /** How many contracts the work has, when more than one (the firm is the one with the largest). */
  contracts?: number;
  fiscal_year?: Bilingual;
}

/* ───────────────────────── labels ───────────────────────── */

const DATE_LABELS: Record<FactDateKind, Bilingual> = {
  tender_expected: { bn: 'টেন্ডার আসার কথা', en: 'Tender expected' },
  tender_published: { bn: 'টেন্ডার প্রকাশ', en: 'Tender published' },
  tender_closes: { bn: 'টেন্ডার জমার শেষ সময়', en: 'Tender closes' },
  contract_signed: { bn: 'চুক্তি সই', en: 'Contract signed' },
  planned_start: { bn: 'কাজ শুরুর পরিকল্পিত তারিখ', en: 'Planned start' },
  planned_completion: { bn: 'কাজ শেষ হওয়ার পরিকল্পিত তারিখ', en: 'Planned completion' },
  finished: { bn: 'কাজ শেষ হয়েছে', en: 'Finished' },
  cancelled: { bn: 'বাতিল হয়েছে', en: 'Cancelled' },
};

const NATURE_LABELS: Record<string, Bilingual> = {
  works: { bn: 'নির্মাণ বা মেরামতের কাজ', en: 'Works (building or repair)' },
  goods: { bn: 'মালামাল কেনা', en: 'Goods (buying things)' },
  services: { bn: 'সেবা কেনা', en: 'Services' },
};

/* ───────────────────────── helpers ───────────────────────── */

const both = (f: (lang: Lang) => string): Bilingual => ({ bn: f('bn'), en: f('en') });

/** One spelling for every string: the data writes য় (and ড়, ঢ়) as one code point or two. */
export function nfc(text: string): string {
  return text.normalize('NFC');
}

// e-GP pages sometimes leak a piece of their own script into a field ("//findDevPart();").
const PAGE_CODE = /^\/\/|\(\);|[{}]|\bfunction\b/;

function clean(text: string | null | undefined, max = 0): string | undefined {
  if (!text) return undefined;
  let t = nfc(text).replace(/\s+/g, ' ').trim();
  if (!t || PAGE_CODE.test(t)) return undefined;
  if (max && t.length > max) {
    const cut = t.slice(0, max);
    const space = cut.lastIndexOf(' ');
    t = `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, '')} …`;
  }
  return t;
}

/** Letters and digits only, for "does the description say more than the title". */
function gist(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function saysMore(extra: string | undefined, title: string | null): string | undefined {
  if (!extra) return undefined;
  if (!title) return extra;
  const a = gist(extra);
  const b = gist(title);
  if (!a || a === b || b.includes(a)) return undefined;
  if (a.startsWith(b) && a.length - b.length < 12) return undefined;
  return extra;
}

/** The Dhaka calendar date of a date or timestamp, "2026-12-10". */
export function dhakaDate(input: string | null | undefined): string | null {
  const p = dhakaParts(input ?? null);
  if (!p) return null;
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function dateText(iso: string): Bilingual {
  const [y, m, d] = iso.split('-').map(Number);
  return {
    bn: nfc(`${toDigits(d, 'bn')} ${BN_MONTHS[m - 1]} ${toDigits(y, 'bn')}`),
    en: `${d} ${EN_MONTHS[m - 1]} ${y}`,
  };
}

function factDate(kind: FactDateKind, input: string | null | undefined, withTime = false): FactDate | null {
  const date = dhakaDate(input);
  if (!date) return null;
  const out: FactDate = { kind, label: DATE_LABELS[kind], date, text: dateText(date) };
  // A bare date has no time; a timestamp at Dhaka midnight is a date too.
  if (withTime && input && /T|\s\d/.test(input)) {
    const p = dhakaParts(input)!;
    if (p.hour !== 0 || p.minute !== 0) out.time = both((lang) => nfc(formatTime(input, lang)));
  }
  return out;
}

function money(kind: ValueKind, taka: string | null | undefined): FactMoney | null {
  const n = taka === null || taka === undefined ? NaN : Number(taka);
  if (!Number.isFinite(n) || n <= 0) return null;
  const bn = takaParts(n, 'bn')!;
  const en = takaParts(n, 'en')!;
  return {
    kind,
    label: both((lang) => valueKindLabel(kind, lang)),
    taka: String(Math.round(n * 100) / 100),
    about: { bn: nfc(`${bn.value}${bn.unit ? ` ${bn.unit}` : ''} টাকা`), en: en.text },
    exact: { bn: `${formatNumber(Math.round(n), 'bn')} টাকা`, en: `Tk ${formatNumber(Math.round(n), 'en')}` },
  };
}

const KIND_PREFERENCE: Record<string, number> = { contract: 0, tender: 1, local_work: 2, project: 3, plan: 4 };

/** The records, the most advanced first: a contract says more about today than a plan. */
function byAdvance(records: WorkRecord[]): WorkRecord[] {
  return [...records].sort((a, b) => (KIND_PREFERENCE[a.kind] ?? 9) - (KIND_PREFERENCE[b.kind] ?? 9));
}

function firstOf<T>(records: WorkRecord[], pick: (r: WorkRecord) => T | null | undefined): T | undefined {
  for (const r of records) {
    const v = pick(r);
    if (v !== null && v !== undefined && v !== '') return v;
  }
  return undefined;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
const NOT_APPLICABLE = /^(not applicable|n\/?a|none|-+)$/i;

/* ───────────────────────── the sheet ───────────────────────── */

/** The fact sheet of a work, from getWork(). Pure: the same work gives the same sheet and hash. */
export function buildFactSheet(work: WorkFull): FactSheet {
  const records = byAdvance(work.records);
  const title = clean(work.titleEn ?? work.titleBn ?? firstOf(records, (r) => r.titleEn ?? r.titleBn), 400) ?? null;
  const titleLang: 'en' | 'bn' = work.titleEn ? 'en' : work.titleBn ? 'bn' : /[ঀ-৿]/.test(title ?? '') ? 'bn' : 'en';

  const description = saysMore(clean(firstOf(records, (r) => r.description), 300), title);
  const locationText = saysMore(
    clean(
      firstOf(records, (r) => {
        const d = r.detail;
        const lot = d.lot && typeof d.lot === 'object' ? (d.lot as Record<string, unknown>) : null;
        return str(d.work_location) ?? str(lot?.location) ?? str(d.ward);
      }),
      160,
    ),
    title,
  );

  const nature = work.nature && NATURE_LABELS[work.nature] ? { key: work.nature, ...NATURE_LABELS[work.nature] } : undefined;

  // Where: the most precise places, then the larger places they lie in.
  const best = work.places.filter((p) => p.precision === work.bestPrecision && p.place);
  const seen = new Set<string>();
  const places: FactPlace[] = [];
  for (const p of best) {
    if (!p.place || seen.has(p.place.placeId)) continue;
    seen.add(p.place.placeId);
    places.push({ bn: nfc(placeName(p.place, 'bn')), en: placeName(p.place, 'en'), in_bn: nfc(placeName(p.place, 'bn', 'in')) });
  }
  const shown = places.slice(0, 3);
  const trailOf = (tier: string) => work.trail.find((p) => p.tier === tier);
  const placeIds = new Set(best.map((p) => p.place?.placeId));
  const larger = (tier: string): Bilingual | undefined => {
    const p = trailOf(tier);
    if (!p || placeIds.has(p.placeId) || work.bestPrecision >= 6) return undefined;
    return { bn: nfc(placeName(p, 'bn')), en: placeName(p, 'en') };
  };
  const upazila = larger('upazila') ?? larger('city_corporation');

  const organization = clean(firstOf(records, (r) => r.organization) ?? work.office?.organization);
  const fundingRaw = clean(firstOf(records, (r) => r.fundingSource));
  const funding = fundingRaw ? { as_published: fundingRaw, ...(fundingWords(fundingRaw) ?? {}) } : undefined;
  const project = clean(firstOf(records, (r) => (r.projectName && !NOT_APPLICABLE.test(r.projectName.trim()) ? r.projectName : null)), 160);

  const moneyRows = [
    money('estimate', work.estimateTaka),
    money('contract', work.contractTaka),
    work.card.valueKind === 'allocation' ? money('allocation', work.card.valueTaka) : null,
  ].filter((m): m is FactMoney => m !== null);

  const plan = records.find((r) => r.kind === 'plan');
  const stage = work.stage;
  const dates = [
    stage === 'planned' ? factDate('tender_expected', str(plan?.detail.planned_advertisement)) : null,
    factDate('tender_published', work.publishedAt),
    factDate('tender_closes', work.closesAt, true),
    factDate('contract_signed', work.signedAt),
    factDate('planned_start', firstOf(records, (r) => r.plannedStart)),
    factDate('planned_completion', work.plannedCompletion),
    stage === 'completed'
      ? factDate(
          'finished',
          records
            .map((r) => r.actualEnd)
            .filter((d): d is string => !!d)
            .sort()
            .at(-1) ?? (work.baseStage === 'completed' ? work.stageAt : null),
        )
      : null,
    stage === 'cancelled' ? factDate('cancelled', work.stageAt) : null,
  ].filter((d): d is FactDate => d !== null);

  const sheet: FactSheet = {
    v: FACT_SHEET_VERSION,
    record_id: work.recordId,
    stage: { key: stage, ...both((lang) => stageLabel(stage, lang)) },
    what: {
      title,
      title_lang: titleLang,
      ...(description ? { description } : {}),
      ...(locationText ? { location_text: locationText } : {}),
      type: { key: work.card.workType, ...both((lang) => workTypeLabel(work.card.workType, lang)) },
      ...(nature ? { nature } : {}),
    },
    where: {
      precision: { level: work.bestPrecision, ...both((lang) => precisionBadge(work.bestPrecision, lang)) },
      places: shown,
      ...(places.length > shown.length ? { more_places: places.length - shown.length } : {}),
      ...(upazila && work.bestPrecision <= 3 ? { upazila } : {}),
      ...(larger('district') ? { district: larger('district') } : {}),
      ...(larger('division') ? { division: larger('division') } : {}),
      ...(work.bestPrecision >= 6 && work.officeDistrict
        ? { office_district: { bn: nfc(placeName(work.officeDistrict, 'bn')), en: placeName(work.officeDistrict, 'en') } }
        : {}),
    },
    buyer: {
      ...(organization ? { organization: { en: organization, ...(organizationBn(organization) ? { bn: organizationBn(organization)! } : {}) } } : {}),
      ...(clean(work.office?.name ?? firstOf(records, (r) => r.officeName)) ? { office: clean(work.office?.name ?? firstOf(records, (r) => r.officeName)) } : {}),
      ...(!organization && clean(work.ministry) ? { ministry: clean(work.ministry) } : {}),
      ...(funding ? { funding } : {}),
      ...(clean(firstOf(records, (r) => r.developmentPartner)) ? { development_partner: clean(firstOf(records, (r) => r.developmentPartner)) } : {}),
      ...(project ? { project } : {}),
    },
    money: moneyRows,
    dates,
    ...(work.firm ? { firm: clean(work.firm.name) } : {}),
    ...(work.counts.contracts > 1 ? { contracts: work.counts.contracts } : {}),
    ...(work.fiscalYear && formatFiscalYear(work.fiscalYear, 'en') !== '—'
      ? { fiscal_year: both((lang) => formatFiscalYear(work.fiscalYear, lang)) }
      : {}),
  };
  return sheet;
}

/* ───────────────────────── hash ───────────────────────── */

/** JSON with keys in a fixed order and undefined dropped: the same facts give the same bytes. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** The first 32 hex digits of the SHA-256 of the canonical sheet. */
export function factSheetHash(sheet: FactSheet): string {
  return createHash('sha256').update(canonicalJson(sheet)).digest('hex').slice(0, 32);
}

/* ───────────────────────── what the checks need ───────────────────────── */

/** Every string in the sheet, for the name and number checks. */
export function sheetStrings(sheet: FactSheet): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(nfc(v));
    else if (typeof v === 'number') out.push(String(v));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(sheet);
  return out;
}

/** The amounts of the sheet in taka. */
export function sheetAmounts(sheet: FactSheet): number[] {
  return sheet.money.map((m) => Number(m.taka)).filter((n) => Number.isFinite(n));
}

/** The dates of the sheet, "YYYY-MM-DD". */
export function sheetDates(sheet: FactSheet): string[] {
  return sheet.dates.map((d) => d.date);
}
