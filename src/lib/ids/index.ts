// The ids that appear in DeshMap's URLs and in `app` tables (docs/DATA.md "Ids"). Everything a
// visitor or a URL hands us goes through here before it reaches a query, so a bad id is a 404, never
// a database error. Pure functions; safe in the browser.

import { toAsciiDigits } from '../format';

/* ───────────── record ids: T-<tender>, C-<contract>, P-<plan line>, L-<portal line>, G-<ADP project>,
 * and the other sources of round 2, R1 (docs/DATA.md "Ids"): A-<ADP code>, E-<ECNEC approval>,
 * WN-/WC- (World Bank award notice / contract), B-/BN- (BPPA award report / notice), MC-/MN- (AIIB
 * contract / AIIB or IsDB award notice), ER-<ERD AIMS project>, R-/DL- (DDM relief order / district
 * or upazila relief office notice), AP-<agency list project> ───────────── */

export const RECORD_PREFIXES = {
  T: 'tender',
  C: 'contract',
  P: 'plan',
  L: 'local_work',
  G: 'project',
  A: 'adp_project',
  E: 'ecnec_approval',
  WN: 'wb_award',
  WC: 'wb_contract',
  B: 'bppa_award',
  BN: 'bppa_noa',
  MC: 'aiib_contract',
  MN: 'mdb_award',
  ER: 'aid_project',
  R: 'relief_order',
  DL: 'relief_local',
  AP: 'agency_project',
} as const;
export type RecordPrefix = keyof typeof RECORD_PREFIXES;
export type RecordIdKind = (typeof RECORD_PREFIXES)[RecordPrefix];

const PREFIX_OF = Object.fromEntries(Object.entries(RECORD_PREFIXES).map(([p, k]) => [k, p])) as Record<RecordIdKind, RecordPrefix>;

export interface RecordIdParts {
  kind: RecordIdKind;
  /** The source's own id: digits (T, C, P, …), 12 hex digits (L, AP), a UUID (G), … (KEY below). */
  key: string;
  /** The canonical form, e.g. "T-1048576". */
  id: string;
}

// e-GP ids are positive integers well under 2^53; 16 digits leaves room and keeps out nonsense.
const NUMERIC_KEY = /^[1-9]\d{0,15}$/;
const HEX12 = /^[0-9a-f]{12}$/;
/** What each prefix's key looks like; anything else is not an id (a 404, never a query). */
const KEY: Record<RecordPrefix, RegExp> = {
  T: NUMERIC_KEY,
  C: NUMERIC_KEY,
  P: NUMERIC_KEY,
  L: HEX12,
  G: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  A: /^\d{9}$/,
  E: /^[0-9a-f]{24}$/,
  WN: /^OP\d{8}$/,
  WC: NUMERIC_KEY,
  B: NUMERIC_KEY,
  BN: NUMERIC_KEY,
  MC: /^[0-9a-f]{24}-\d{1,3}$/,
  MN: /^(?:aiib-[0-9a-f]{24}|isdb-\d{1,8})$/,
  ER: NUMERIC_KEY,
  R: NUMERIC_KEY,
  DL: NUMERIC_KEY,
  AP: HEX12,
};
/** Keys whose letters are lower case in the canonical form (typed in either case). */
const LOWER_KEY = new Set<RecordPrefix>(['L', 'G', 'E', 'MC', 'MN', 'AP']);
/** Longest prefixes first, so "BN-" is not read as "B-" followed by "N-…". */
const PREFIX_RE = new RegExp(`^(${Object.keys(RECORD_PREFIXES).sort((a, b) => b.length - a.length).join('|')})-(.+)$`, 'i');

function canonicalKey(prefix: RecordPrefix, key: string): string {
  if (LOWER_KEY.has(prefix)) return key.toLowerCase();
  if (prefix === 'WN') return key.toUpperCase();
  return key;
}

/**
 * Reads a record id as typed or linked: "T-1048576", "t-1048576", "T-১০৪৮৫৭৬", " C-907694 ".
 * Null for anything that is not one. The result's `id` is the form stored in `pub.record`.
 */
export function parseRecordId(input: string | null | undefined): RecordIdParts | null {
  if (!input) return null;
  let text: string;
  try {
    text = decodeURIComponent(input);
  } catch {
    return null;
  }
  text = toAsciiDigits(text.trim());
  const m = PREFIX_RE.exec(text);
  if (!m) return null;
  const prefix = m[1].toUpperCase() as RecordPrefix;
  const key = canonicalKey(prefix, m[2]);
  if (!KEY[prefix].test(key)) return null;
  return { kind: RECORD_PREFIXES[prefix], key, id: `${prefix}-${key}` };
}

export function formatRecordId(kind: RecordIdKind, key: string | number): string {
  return `${PREFIX_OF[kind]}-${key}`;
}

export function isRecordId(input: string | null | undefined): boolean {
  const parsed = parseRecordId(input);
  return parsed !== null && parsed.id === input;
}

/** `/w/<recordId>` — the public address of a work; any member record id leads to the same work. */
export function workPath(recordId: string): string {
  return `/w/${encodeURIComponent(recordId)}`;
}

/* ───────────── numeric ids: work_id, firm_id, office_id (bigint, below 2^53) ───────────── */

/**
 * A firm, office or work id from a URL, as the decimal string the database client also uses for
 * bigint. Null unless it is a plain positive integer that fits a JavaScript number exactly.
 */
export function parseNumericId(input: string | null | undefined): string | null {
  if (!input) return null;
  const text = toAsciiDigits(input.trim());
  if (!NUMERIC_KEY.test(text)) return null;
  return Number.isSafeInteger(Number(text)) ? text : null;
}

export function firmPath(firmId: string | number): string {
  return `/firm/${firmId}`;
}

export function officePath(officeId: string | number): string {
  return `/office/${officeId}`;
}

/* ───────────── places: ids ("U-166", "UN-3483", "CC-dhaka_north", "BD") and slugs ("gazipur-kapasia") ───────────── */

const PLACE_ID = /^(BD|(?:DIV|D|U|UN|CC|PS)-[A-Za-z0-9_-]{1,60})$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isPlaceId(input: string): boolean {
  return PLACE_ID.test(input);
}

/** What `/place/<x>` was given: a place id (upper-case prefix) or a slug (lower case). Null for neither. */
export function parsePlaceRef(input: string | null | undefined): { placeId: string } | { slug: string } | null {
  if (!input) return null;
  let text: string;
  try {
    text = decodeURIComponent(input).trim();
  } catch {
    return null;
  }
  if (PLACE_ID.test(text)) return { placeId: text };
  if (text.length <= 120 && SLUG.test(text)) return { slug: text };
  return null;
}

/** `/place/<slug>` reads best; the id works too and is what `app` tables store. */
export function placePath(place: { slug?: string | null; placeId: string }): string {
  return `/place/${place.slug || encodeURIComponent(place.placeId)}`;
}

/**
 * A lowercase ASCII slug: "Cox's Bazar Sadar" → "coxs-bazar-sadar". Accents are dropped; anything
 * that is not a letter or digit separates words. Bangla text has no ASCII form here and gives "".
 */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
