// The rules that turn DeshMap's works into OCDS 1.1 (docs/SPEC.md §12, the mapping is on /data):
// identifiers, procurement method and category, statuses, dates, money and locations. Pure
// functions with tests beside them (rules.test.ts).

import { createHash } from 'node:crypto';
import { placeName } from '../i18n/place-name';
import { precisionBadge, type Precision } from '../i18n/glossary';
import type { OcdsLocation, OcdsValue, OcdsWorkPlace } from './types';

/* ───────────── identifiers ───────────── */

/**
 * The ocid prefix. Provisional: OCDS prefixes are issued by the Open Contracting Partnership
 * ("ocds-" + 6 characters) and DeshMap has not registered one yet (said on /data).
 */
export const OCID_PREFIX = 'ocds-deshmap-';

/** Gazetteer scheme of DeshMap's place ids ("U-166"); /api/v1/places/{id} resolves each. */
export const GAZETTEER_SCHEME = 'DESHMAP';

/** Classification scheme of DeshMap's rule-based work types (docs/DATA.md §4). */
export const WORK_TYPE_SCHEME = 'DESHMAP-WORK-TYPE';

/**
 * `etl.stable_id(text)`: the first 52 bits of md5, as a decimal string — how the build derives a
 * work id from the work's root record (docs/DATA.md "Ids").
 */
export function stableId(text: string): string {
  const hex = createHash('md5').update(text, 'utf8').digest('hex').slice(0, 13);
  return BigInt(`0x${hex}`).toString();
}

/**
 * The record a work was named after: its plan package, else its tender, else its contract. That is
 * the record whose stable id is the work id, so it is found without knowing the linking rules.
 */
export function rootRecordId(workId: string, recordIds: readonly string[]): string | null {
  return recordIds.find((id) => stableId(id) === workId) ?? null;
}

/**
 * The work's Open Contracting ID: the prefix and the root record id ("ocds-deshmap-P-346833"), as
 * stable as the work itself. If no member is the root (not seen in the data), the work id after "W".
 */
export function ocidFor(workId: string, recordIds: readonly string[]): string {
  const root = rootRecordId(workId, recordIds);
  return `${OCID_PREFIX}${root ?? `W${workId}`}`;
}

/** What an ocid names: a record id (any member resolves to the work) or, for the fallback form, a work id. */
export function parseOcid(text: string): { recordId: string } | { workId: string } | null {
  if (!text.startsWith(OCID_PREFIX)) return null;
  const rest = text.slice(OCID_PREFIX.length);
  const w = /^W(\d{1,16})$/.exec(rest);
  if (w) return { workId: w[1] };
  return rest ? { recordId: rest } : null;
}

/* ───────────── procurement method and category ───────────── */

export type OcdsMethod = 'open' | 'selective' | 'limited' | 'direct';

// Bangladesh's Public Procurement Rules name the method; OCDS has four. Matched on the e-GP
// wording and its abbreviations, longest-meaning first.
const METHODS: [RegExp, OcdsMethod][] = [
  [/\b(DPM|SSS)\b|DIRECT PROCUREMENT|SINGLE SOURCE/, 'direct'],
  [/\b(QCBS|SFB|LCS|SBCQ|SFQ)\b|QUALITY COST|FIXED BUDGET|LEAST COST|CONSULTANTS QUALIFICATION/, 'selective'],
  [/\b(LTM|RFQ|RFQU|RFQL|IC)\b|LIMITED TENDERING|REQUEST FOR QUOTATION|INDIVIDUAL CONSULTANT/, 'limited'],
  [/\b(OTM|OSTETM|TSTM)\b|OPEN TENDERING|ONE STAGE TWO ENVELOPES?|TWO STAGE TENDERING|DESIGN CONTEST/, 'open'],
];

/**
 * The OCDS method for an e-GP method as published. Open tendering (one or two envelopes, two
 * stages) is `open`; limited tendering and requests for quotation go to suppliers the office picks:
 * `limited`; consultant selection from a shortlist: `selective`; direct procurement and single
 * source: `direct`. Null when it cannot be told (Community Service Organisation, blank) — the
 * published words still go in `procurementMethodDetails`.
 */
export function procurementMethod(published: string | null | undefined): OcdsMethod | null {
  if (!published) return null;
  const text = published.toUpperCase();
  for (const [pattern, method] of METHODS) if (pattern.test(text)) return method;
  return null;
}

export function procurementCategory(nature: string | null | undefined): 'goods' | 'works' | 'services' | null {
  const n = nature?.trim().toLowerCase();
  return n === 'goods' || n === 'works' || n === 'services' ? n : null;
}

/* ───────────── dates and money ───────────── */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

/**
 * An OCDS date-time. A calendar date ("2025-05-07", how e-GP prints most dates) is midnight in
 * Dhaka; a timestamp keeps its instant, in UTC. Null for anything else.
 */
export function ocdsDateTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (DATE_ONLY.test(text)) {
    const [y, m, d] = text.split('-').map(Number);
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
    return `${text}T00:00:00+06:00`;
  }
  if (WITH_ZONE.test(text)) {
    const t = Date.parse(text);
    return Number.isNaN(t) ? null : new Date(t).toISOString().replace('.000Z', 'Z');
  }
  return null;
}

/** The latest of some OCDS date-times (null when none). */
export function latestDate(dates: (string | null | undefined)[]): string | null {
  let best: string | null = null;
  let bestT = -Infinity;
  for (const d of dates) {
    if (!d) continue;
    const t = Date.parse(d);
    if (!Number.isNaN(t) && t > bestT) {
      best = d;
      bestT = t;
    }
  }
  return best;
}

/** Taka as an OCDS value; null for a missing, unreadable or negative amount. */
export function money(taka: string | number | null | undefined): OcdsValue | null {
  if (taka === null || taka === undefined || taka === '') return null;
  const amount = Number(taka);
  return Number.isFinite(amount) && amount >= 0 ? { amount, currency: 'BDT' } : null;
}

/** An absolute http(s) URL, normalised (spaces and the like percent-encoded); null otherwise. */
export function cleanUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

/* ───────────── statuses ───────────── */

/**
 * `tender.status` from the work's stage: a package not yet tendered is `planned`; an open or closed
 * tender awaiting award is `active`; a tender that led to a contract is `complete` (also when the
 * contract was later terminated); a cancelled tender with no contract is `cancelled`.
 */
export function tenderStatus(stage: string, hasContract: boolean): 'planned' | 'active' | 'cancelled' | 'complete' {
  if (hasContract) return 'complete';
  if (stage === 'cancelled') return 'cancelled';
  if (stage === 'tender_open' || stage === 'tender_closed') return 'active';
  return 'planned';
}

export interface ContractFacts {
  /** The contract's own published completion: eCMS "Completed" or an experience certificate. */
  completed: boolean;
  plannedCompletion: string | null;
  actualEnd: string | null;
}

export interface WorkFacts {
  stage: string;
  overdue: boolean;
  statusPublished: boolean;
}

export interface ContractState {
  status: 'active' | 'terminated' | null;
  /** The completion milestone's status; null = nothing published says (DeshMap's "completion not published"). */
  milestone: 'scheduled' | 'met' | 'notMet' | null;
  /** Ended early: the latest tender notice says "Contract Terminated" (docs/DATA.md "Stage and overdue"). */
  terminatedEarly: boolean;
}

/**
 * One contract's OCDS status and completion milestone, by the same rules as DeshMap's stages
 * (docs/DATA.md "Stage and overdue"). In OCDS 1.1 `terminated` is any contract that has come to a
 * close, completed or ended early. A contract past its planned completion that no current status
 * source speaks for gets no status at all, rather than an `active` nothing published supports.
 */
export function contractState(contract: ContractFacts, work: WorkFacts, today: string): ContractState {
  if (contract.completed || work.stage === 'completed') return { status: 'terminated', milestone: 'met', terminatedEarly: false };
  if (work.stage === 'cancelled') return { status: 'terminated', milestone: null, terminatedEarly: true };
  if (work.overdue) return { status: 'active', milestone: 'notMet', terminatedEarly: false };
  // A current status source says it is still going (its own end may extend the planned one).
  if (work.statusPublished) return { status: 'active', milestone: 'scheduled', terminatedEarly: false };
  const due = contract.plannedCompletion;
  if (due && due < today) return { status: null, milestone: null, terminatedEarly: false };
  return { status: 'active', milestone: due ? 'scheduled' : null, terminatedEarly: false };
}

/** Whether a contract record publishes its own completion (record status, eCMS line or certificate). */
export function contractCompleted(status: string | null, detail: Record<string, unknown>): boolean {
  const said = (v: unknown) => typeof v === 'object' && v !== null && (v as Record<string, unknown>).status === 'Completed';
  return status === 'Completed' || said(detail.ecms) || said(detail.experience_certificate);
}

/* ───────────── locations (the OCDS Location extension) ───────────── */

/**
 * The places of a work grouped by precision, most precise first; P6 (not placed) is left out: it
 * gets no location at all, never the buying office's district.
 */
export function locationGroups(places: readonly OcdsWorkPlace[]): OcdsWorkPlace[][] {
  const groups = new Map<Precision, OcdsWorkPlace[]>();
  for (const p of places) {
    if (p.precision === 6) continue;
    const g = groups.get(p.precision) ?? [];
    g.push(p);
    groups.set(p.precision, g);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([, g]) => g.sort((x, y) => x.seq - y.seq));
}

function placeText(p: OcdsWorkPlace): string | null {
  if (!p.place) return null;
  const name = placeName(p.place, 'en');
  const inDistrict = p.place.districtNameEn && p.place.tier !== 'district' && p.place.tier !== 'division' && p.place.tier !== 'national';
  return inDistrict ? `${name}, ${p.place.districtNameEn} District` : name;
}

/** Coordinates of a GeoJSON point or (multi)line as lists to merge. */
function partsOf(g: OcdsWorkPlace['geometry']): { points: unknown[]; lines: unknown[] } {
  if (!g || !Array.isArray(g.coordinates)) return { points: [], lines: [] };
  switch (g.type) {
    case 'Point':
      return { points: [g.coordinates], lines: [] };
    case 'MultiPoint':
      return { points: g.coordinates as unknown[], lines: [] };
    case 'LineString':
      return { points: [], lines: [g.coordinates] };
    case 'MultiLineString':
      return { points: [], lines: g.coordinates as unknown[] };
    default:
      return { points: [], lines: [] };
  }
}

/**
 * The OCDS location of one precision group. P1 and P2 carry their GeoJSON (a point or points, a
 * road line or lines) — never a point for anything coarser, never a centroid (CLAUDE.md "Location
 * honesty"); every group names its places as gazetteer entries (DeshMap place ids), and the
 * description says in words how precise it is.
 */
/** An RHD road number as DeshMap stores it (`N3`, `R281`, `Z1412`). */
export const RHD_ROAD_NO = /^[NRZ][1-9]\d{0,3}$/;

export function locationOf(group: readonly OcdsWorkPlace[]): OcdsLocation | null {
  if (group.length === 0) return null;
  const precision = group[0].precision;
  const ids = [...new Set(group.map((p) => p.place?.placeId).filter((id): id is string => !!id))];
  const names = [...new Set(group.map(placeText).filter((t): t is string => !!t))];
  const roads = [...new Set(group.map((p) => p.roadCode).filter((c): c is string => !!c))];

  let geometry: OcdsLocation['geometry'];
  if (precision === 1 || precision === 2) {
    const points = group.flatMap((p) => partsOf(p.geometry).points);
    const lines = group.flatMap((p) => partsOf(p.geometry).lines);
    if (precision === 1 && points.length) geometry = points.length === 1 ? { type: 'Point', coordinates: points[0] as unknown[] } : { type: 'MultiPoint', coordinates: points };
    if (precision === 2 && lines.length) geometry = lines.length === 1 ? { type: 'LineString', coordinates: lines[0] as unknown[] } : { type: 'MultiLineString', coordinates: lines };
  }
  if (!geometry && ids.length === 0) return null;

  // A 9-digit code is LGED's; N/R/Z numbers are RHD's (card K7). Anything else is named plainly.
  const lged = roads.filter((c) => /^\d{9}$/.test(c));
  const rhd = roads.filter((c) => RHD_ROAD_NO.test(c));
  const other = roads.filter((c) => !lged.includes(c) && !rhd.includes(c));
  const roadWords = [
    lged.length ? `LGED road ${lged.join(', ')}` : null,
    rhd.length ? `RHD road ${rhd.join(', ')}` : null,
    other.length ? `road ${other.join(', ')}` : null,
  ].filter(Boolean);
  const where = [roadWords.length ? roadWords.join(', ') : null, names.length ? (precision <= 2 ? `in ${names.join('; ')}` : names.join('; ')) : null]
    .filter(Boolean)
    .join(', ');
  const description = `${precisionBadge(precision, 'en')} (DeshMap precision P${precision})${where ? `: ${where}` : ''}`;
  return {
    description,
    ...(geometry ? { geometry } : {}),
    ...(ids.length ? { gazetteer: { scheme: GAZETTEER_SCHEME, identifiers: ids } } : {}),
  };
}

/* ───────────── release identity ───────────── */

/** Removes undefined, null, empty strings, empty arrays and empty objects, deeply: OCDS leaves out what is not known. */
export function compact<T>(value: T): T {
  if (Array.isArray(value)) return value.map(compact).filter((v) => !isEmpty(v)) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const c = compact(v);
      if (!isEmpty(c)) out[k] = c;
    }
    return out as T;
  }
  return value;
}

function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0;
  return false;
}

/**
 * A release id that changes exactly when the release does: the root record id and a hash of the
 * release's content. DeshMap rebuilds its data every night and keeps no history, so each version of
 * a work is published as its own immutable release.
 */
export function releaseId(rootId: string, content: unknown): string {
  const hash = createHash('sha256').update(JSON.stringify(content), 'utf8').digest('hex').slice(0, 12);
  return `${rootId}-${hash}`;
}
