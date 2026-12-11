// Citizen confirmation of a work's site (docs/LOCATE.md "Method 8", db/migrations/142_site_confirm.sql):
// which site an answer is about (its key), how answers add up to an outcome, and what the phone
// decides on its own (whether to ask, whether "Pin it here" may be offered). Pure functions, safe in
// the browser: the phone's position is used here and never leaves it.
//
// The same rules exist in SQL: app.site_outcome / app.site_tally (migration 142) for the work page,
// and etl/build/hooks/site_confirm.sql (etl.site_place_key) for the nightly build. Tests keep them
// equal (confirm.test.ts, confirm.int.test.ts).

import type { LngLat } from '../map/config';
import { distanceMeters } from './rules';

export const CONFIRM_ANSWERS = ['yes', 'no', 'not_sure'] as const;
export type ConfirmAnswer = (typeof CONFIRM_ANSWERS)[number];

export const SITE_OUTCOMES = ['open', 'confirmed', 'review', 'disputed'] as const;
export type SiteOutcome = (typeof SITE_OUTCOMES)[number];

/** A photo whose own GPS lies this close to a pin counts as a "yes" for that pin once approved. */
export const PHOTO_YES_METRES = 300;
/** The phone asks "Is this the site?" when it is this close to the site, or when it does not know where it is. */
export const ASK_WITHIN_METRES = 300;
/** A rough fix widens the ask distance by its accuracy, up to this much. */
export const ASK_ACCURACY_CAP_METRES = 100;
/** "Pin it here" is offered only when the phone knows its position at least this well. */
export const PIN_HERE_MAX_ACCURACY_METRES = 50;
/** The zoom of the small map that shows the person what "Pin it here" sends. */
export const PIN_HERE_ZOOM = 17;

/* ───────────────────────── which site ───────────────────────── */

/** What placeKey needs to know about one place of a work (WorkPlace, a near-me feature, a build row). */
export interface KeyablePlace {
  precision: number;
  featureId?: string | null;
  roadCode?: string | null;
  /** A road stretch's stated chainage in metres, both ends included (src/lib/loc/how.ts parseStretch). */
  stretch?: readonly [number, number] | null;
  /** The point of a pin (lng, lat), as the page has it (6 decimals). */
  point?: LngLat | null;
  /** An approved citizen pin's contribution id. */
  citizenId?: string | null;
}

/** Micro-degrees, the pin's key: the same number the build gets from round(x * 1e6). */
export const microDegrees = (v: number): number => Math.round(v * 1e6);

/**
 * The key of the site an answer is about, or null when the place is not a site (P3-P6, a line
 * without a road code). Stable across nightly builds as long as the site itself does not change; a
 * pin that moves is a new site, and earlier answers stop counting for it, as they should.
 */
export function placeKey(p: KeyablePlace): string | null {
  if (p.precision !== 1 && p.precision !== 2) return null;
  if (p.citizenId && /^\d{1,16}$/.test(p.citizenId)) return `citizen:${p.citizenId}`;
  if (p.featureId && /^[a-z][a-z0-9_]*:\S{1,120}$/.test(p.featureId)) return p.featureId;
  const road = p.roadCode && /^[A-Za-z0-9-]{1,40}$/.test(p.roadCode) ? p.roadCode : null;
  if (p.precision === 2 && road && p.stretch) return `stretch:${road}:${p.stretch[0]}-${p.stretch[1]}`;
  if (p.precision === 2 && road) return `road:${road}`;
  if (p.precision === 1 && p.point && Number.isFinite(p.point[0]) && Number.isFinite(p.point[1])) {
    return `typed:${microDegrees(p.point[0])}:${microDegrees(p.point[1])}`;
  }
  return null;
}

/** A key as the browser may send it (the server checks it is one of the work's sites). */
export function isPlaceKey(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 3 && value.length <= 160 && !/\s/.test(value) && /^[a-z][a-z0-9_]*:/.test(value);
}

/* ───────────────────────── the outcome ───────────────────────── */

/** The rule (app.site_outcome in SQL): each person counted once. */
export function siteOutcome(yes: number, no: number): SiteOutcome {
  if (no >= 2) return 'disputed';
  if (no === 1) return 'review';
  if (yes >= 2) return 'confirmed';
  return 'open';
}

/** One counted answer (app.site_vote). */
export interface SiteVote {
  placeKey: string;
  /**
   * Who answered, as app.site_vote resolves it (app.site_person, migration 142): a device and every
   * account it has signed in with are one person, labelled 'a:<smallest account>' or, with no
   * account, 'i:<device identity>'. The link is made in SQL, which sees the sign-ins; this file only
   * counts each label once. Votes by a citizen pin's own author on that pin are left out there too.
   */
  person: string;
  answer: ConfirmAnswer;
  via: 'answer' | 'photo';
  at: string;
  contributionId: string;
}

export interface SiteTally {
  placeKey: string;
  yes: number;
  no: number;
  notSure: number;
  outcome: SiteOutcome;
}

/**
 * Answers per site, each person once: their explicit answer over their photo, otherwise their
 * latest (app.site_tally does the same in SQL).
 */
export function tallyVotes(votes: readonly SiteVote[]): Map<string, SiteTally> {
  const latest = new Map<string, SiteVote>();
  const better = (a: SiteVote, b: SiteVote) =>
    a.via !== b.via ? a.via === 'answer' : a.at !== b.at ? a.at > b.at : BigInt(a.contributionId) > BigInt(b.contributionId);
  for (const v of votes) {
    const k = `${v.placeKey}\u0000${v.person}`;
    const seen = latest.get(k);
    if (!seen || better(v, seen)) latest.set(k, v);
  }
  const out = new Map<string, SiteTally>();
  for (const v of latest.values()) {
    const t = out.get(v.placeKey) ?? { placeKey: v.placeKey, yes: 0, no: 0, notSure: 0, outcome: 'open' as SiteOutcome };
    if (v.answer === 'yes') t.yes++;
    else if (v.answer === 'no') t.no++;
    else t.notSure++;
    t.outcome = siteOutcome(t.yes, t.no);
    out.set(v.placeKey, t);
  }
  return out;
}

/* ───────────────────────── on the phone ───────────────────────── */

/** Where the phone is: kept on the phone. */
export interface Fix {
  lng: number;
  lat: number;
  /** Metres (the browser's `coords.accuracy`). */
  accuracy: number;
}

/** A site as the phone sees it: a pin, or a line given as its points. */
export type SiteShape = { kind: 'pin'; at: LngLat } | { kind: 'line'; path: readonly (readonly LngLat[])[] };

/** Metres from a point to the nearest point of a path (equirectangular around the point: exact enough under a few km). */
export function distanceToPath(at: LngLat, path: readonly LngLat[]): number {
  if (!path.length) return Infinity;
  if (path.length === 1) return distanceMeters(at, path[0]);
  const k = Math.cos((at[1] * Math.PI) / 180);
  const xy = ([lng, lat]: LngLat) => [(lng - at[0]) * k * 111_320, (lat - at[1]) * 110_574] as const;
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = xy(path[i - 1]);
    const [bx, by] = xy(path[i]);
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** Metres from the phone to a site. */
export function distanceToSite(at: LngLat, site: SiteShape): number {
  if (site.kind === 'pin') return distanceMeters(at, site.at);
  return Math.min(...site.path.map((part) => distanceToPath(at, part)));
}

/**
 * Whether the phone asks "Is this the site?". Without a position it asks (the person may know the
 * place; a moderator judges). With one, only near the site: a person 5 km away is not looking at it.
 * Only the answer is ever sent, never this distance or the position.
 */
export function shouldAsk(fix: Fix | null, site: SiteShape): boolean {
  if (!fix) return true;
  const slack = Math.min(ASK_ACCURACY_CAP_METRES, Math.max(0, fix.accuracy));
  return distanceToSite([fix.lng, fix.lat], site) <= ASK_WITHIN_METRES + slack;
}

/** Why "Pin it here" cannot be offered, or null when it can. */
export function pinHereBlocked(fix: Fix | null): 'no_position' | 'too_rough' | null {
  if (!fix || !Number.isFinite(fix.lng) || !Number.isFinite(fix.lat)) return 'no_position';
  if (!(fix.accuracy <= PIN_HERE_MAX_ACCURACY_METRES)) return 'too_rough';
  return null;
}

/** The accuracy as said to the person: whole metres, at least 1 (DESIGN "Distances"). */
export function accuracyWords(accuracy: number): number {
  return Math.max(1, Math.round(accuracy));
}

/** The photo-yes check at approval: the nearest photo position to each pin, when within 300 m. */
export function photoYesVotes(photos: readonly LngLat[], pins: readonly { placeKey: string; at: LngLat }[]): { placeKey: string; distanceM: number }[] {
  const out: { placeKey: string; distanceM: number }[] = [];
  for (const pin of pins) {
    let best = Infinity;
    for (const p of photos) best = Math.min(best, distanceMeters(p, pin.at));
    if (best <= PHOTO_YES_METRES) out.push({ placeKey: pin.placeKey, distanceM: Math.round(best) });
  }
  return out;
}

/** Nearest first, for the capture flow's "which work": works with a site within `within` metres. */
export function nearestSites<T extends { sites: { shape: SiteShape }[] }>(at: LngLat, works: readonly T[], within = PHOTO_YES_METRES): (T & { distanceM: number })[] {
  return works
    .map((w) => ({ ...w, distanceM: Math.min(...w.sites.map((s) => distanceToSite(at, s.shape))) }))
    .filter((w) => w.distanceM <= within)
    .sort((a, b) => a.distanceM - b.distanceM);
}
