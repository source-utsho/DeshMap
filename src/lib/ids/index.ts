// The ids that appear in DeshMap's URLs and in `app` tables (docs/DATA.md "Ids"). Everything a
// visitor or a URL hands us goes through here before it reaches a query, so a bad id is a 404, never
// a database error. Pure functions; safe in the browser.

import { toAsciiDigits } from '../format';

/* ───────────── record ids: T-<tender>, C-<contract>, P-<plan line>, L-<portal line>, G-<ADP project> ───────────── */

export const RECORD_PREFIXES = { T: 'tender', C: 'contract', P: 'plan', L: 'local_work', G: 'project' } as const;
export type RecordPrefix = keyof typeof RECORD_PREFIXES;
export type RecordIdKind = (typeof RECORD_PREFIXES)[RecordPrefix];

const PREFIX_OF: Record<RecordIdKind, RecordPrefix> = { tender: 'T', contract: 'C', plan: 'P', local_work: 'L', project: 'G' };

export interface RecordIdParts {
  kind: RecordIdKind;
  /** The source's own id: digits (T, C, P), 12 hex digits (L), a UUID (G). */
  key: string;
  /** The canonical form, e.g. "T-1048576". */
  id: string;
}

// e-GP ids are positive integers well under 2^53; 16 digits leaves room and keeps out nonsense.
const NUMERIC_KEY = /^[1-9]\d{0,15}$/;
const PORTAL_KEY = /^[0-9a-f]{12}$/;
const PROJECT_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function validKey(prefix: RecordPrefix, key: string): boolean {
  if (prefix === 'L') return PORTAL_KEY.test(key);
  if (prefix === 'G') return PROJECT_KEY.test(key);
  return NUMERIC_KEY.test(key);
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
  const m = /^([TCPLGtcplg])-(.+)$/.exec(text);
  if (!m) return null;
  const prefix = m[1].toUpperCase() as RecordPrefix;
  const key = prefix === 'L' || prefix === 'G' ? m[2].toLowerCase() : m[2];
  if (!validKey(prefix, key)) return null;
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
