// The rules of citizens' contributions (docs/SPEC.md §8), in one place for the server, the browser
// and the tests: what may be sent, how text is cleaned, how many photos, how big, who may see a
// photo. Pure functions; safe in the browser (no server imports). The request bodies' schemas are in
// ./bodies.ts: zod stays out of the pages that only need these rules (review round 1, 9 Dec 2026:
// zod's eval probe broke the CSP on /me, /contribute and /admin, and its weight came with it).

import type { StageKey } from '../i18n';
import { BANGLADESH_BBOX, insideBBox, type LngLat } from '../map/config';

export const CONTRIBUTION_KINDS = ['pin', 'photos', 'report', 'confirm', 'open', 'answer'] as const;
export type ContributionKind = (typeof CONTRIBUTION_KINDS)[number];

export const CONTRIBUTION_STATUSES = ['pending', 'approved', 'rejected', 'removed', 'withdrawn'] as const;
export type ContributionStatus = (typeof CONTRIBUTION_STATUSES)[number];

/** docs/SPEC.md §8 "Report": the categories, in the order they are offered. */
export const REPORT_CATEGORIES = ['not_started', 'stopped', 'poor_quality', 'finished_well', 'wrong_info', 'other'] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const PHOTO_TAGS = ['before', 'during', 'after'] as const;
export type PhotoTag = (typeof PHOTO_TAGS)[number];

/** Photos in one submission. */
export const MAX_PHOTOS = 4;
/** Letters in a report, counted as people see them (a Bangla conjunct is one). */
export const MAX_REPORT_LETTERS = 500;
/** A hard cap in code points behind the letter count (Bangla clusters run to 3–4 code points). */
export const MAX_REPORT_CODEPOINTS = 2000;
/**
 * One uploaded photo. The request gate (src/proxy.ts) buffers at most 10 MB of any request body
 * (Next.js `proxyClientMaxBodySize`) and silently cuts the rest, so the limit sits under it; a
 * bigger photo is made smaller in the browser before it is sent.
 */
export const MAX_UPLOAD_BYTES = 9_500_000;
/** Pixels in a photo we will decode at all (a 50-megapixel phone camera is 8,160 × 6,120 = 49.9 M). */
export const MAX_UPLOAD_PIXELS = 50_000_000;
/** The long side at most this many times the short one: a panorama passes, a strip does not. */
export const MAX_PHOTO_ASPECT = 6;
/** Smaller than this on its short side and a photo shows nothing useful. */
export const MIN_PHOTO_SIDE = 240;
/** The stored photo: WebP, at most this on its long side (docs/SPEC.md §8). */
export const PHOTO_MAX_SIDE = 1600;
/** The small copy for lists and the moderation queue. */
export const THUMB_MAX_SIDE = 480;
/** A pin is exact only when it was put down zoomed in this far (about 5 m a pixel on a phone). */
export const MIN_PIN_ZOOM = 15;
/** Uploaded photos waiting to be sent with a submission, per device. */
export const MAX_UNATTACHED_UPLOADS = 8;
/** Items one device may have waiting for a moderator at once. */
export const MAX_PENDING_PER_IDENTITY = 20;
/** Reasons a moderator writes. */
export const MAX_REASON_LETTERS = 300;

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 40;

/* ───────────── text ───────────── */

// C0/C1 controls except tab and newline; bidirectional overrides and isolates (they can make text
// read differently from what it is); invisible format characters except ZWNJ/ZWJ (U+200C/D), which
// Bangla needs to choose a conjunct's form; byte-order marks; the replacement character.
const STRIP = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F؜​‎‏‪-‮⁠-⁤⁦-⁯﻿￹-�]/g;

/**
 * Text a person typed, made safe to store and show: Unicode NFC (so য় is always written the same way), no
 * control or direction-override characters, Windows newlines unified, spaces at line ends and
 * runs of blank lines removed. It is always rendered as text, never as HTML.
 */
export function cleanText(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(STRIP, '')
    .split('\n')
    .map((line) => line.replace(/[   -   　]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** One line: newlines become spaces (display names, reasons). */
export function cleanLine(input: string): string {
  return cleanText(input.replace(/[\r\n]+/g, ' ')).replace(/ {2,}/g, ' ');
}

let segmenter: Intl.Segmenter | null | undefined;

/** Letters as a reader counts them: grapheme clusters, so "ক্ষ" is one. Code points where the browser cannot segment. */
export function letterCount(text: string): number {
  if (segmenter === undefined) segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  if (!segmenter) return [...text].length;
  let n = 0;
  const it = segmenter.segment(text)[Symbol.iterator]();
  while (!it.next().done) n++;
  return n;
}

/** The longest start of `text` with at most `max` letters (never cuts inside a conjunct). */
export function clipLetters(text: string, max: number): string {
  if (segmenter === undefined) letterCount('');
  if (!segmenter) return [...text].slice(0, max).join('');
  let out = '';
  let n = 0;
  for (const { segment } of segmenter.segment(text)) {
    if (++n > max) break;
    out += segment;
  }
  return out;
}

/**
 * One line of a moderator's own (a reason, a name for the log), cleaned and cut to fit: at most
 * `letters` letters and `codePoints` code points (the column's limit), never inside a conjunct.
 */
export function clipLine(input: string, letters: number, codePoints: number): string {
  let text = clipLetters(cleanLine(input), letters);
  for (let n = letterCount(text); [...text].length > codePoints && n > 0; n--) text = clipLetters(text, n - 1);
  return text.trimEnd();
}

/** A reason as stored (app.contribution.reason and app.media.removed_reason hold 500 code points). */
export function cleanReason(input: string): string {
  return clipLine(input, MAX_REASON_LETTERS, 500);
}

export type TextCheck = { ok: true; text: string } | { ok: false; reason: 'empty' | 'too_long' | 'too_short' };

/** A report's words after cleaning: 1–500 letters. */
export function checkReportText(input: string): TextCheck {
  const text = cleanText(input);
  if (!text) return { ok: false, reason: 'empty' };
  if (letterCount(text) > MAX_REPORT_LETTERS || [...text].length > MAX_REPORT_CODEPOINTS) return { ok: false, reason: 'too_long' };
  return { ok: true, text };
}

/**
 * The name an account is shown by (to its owner and to moderators; never next to public
 * contributions). 2–40 letters, one line, and at least one letter or digit of any script.
 */
export function checkDisplayName(input: string): TextCheck {
  const text = cleanLine(input);
  if (!text) return { ok: false, reason: 'empty' };
  const n = letterCount(text);
  if (n < DISPLAY_NAME_MIN || !/[\p{L}\p{N}]/u.test(text)) return { ok: false, reason: 'too_short' };
  // The column holds 80 code points: 40 Bangla letters can be more.
  if (n > DISPLAY_NAME_MAX || [...text].length > 80) return { ok: false, reason: 'too_long' };
  return { ok: true, text };
}

export type PublicNameCheck = TextCheck | { ok: false; reason: 'reserved' };

// Latin look-alikes a name can hide "DeshMap" or "moderator" behind: Cyrillic and Greek letters,
// digits and signs. Applied after NFKD (full-width forms, accents) and lower-casing.
const LATIN_LOOKALIKES: Record<string, string> = {
  а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', ѕ: 's', і: 'i', ј: 'j', һ: 'h', ԁ: 'd',
  α: 'a', ε: 'e', η: 'n', ι: 'i', κ: 'k', μ: 'm', ν: 'v', ο: 'o', ρ: 'p', τ: 't',
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', $: 's', '|': 'i', '!': 'i',
};
// Looked for across the whole name ("Desh Map"), except "admin", looked for inside one word only:
// across words it is in many real names ("Muhammad Mintu").
const LATIN_RESERVED = ['deshmap', 'moderator'];
const LATIN_RESERVED_WORD = ['admin'];

// Bangla spellings fold to a skeleton of consonants: vowel signs, hasanta and ya-phala dropped,
// letters that sound alike made one, every independent vowel made অ. "দেশম্যাপ", "দেস ম্যাপ" and
// "ডেশম্যাপ" are all দসমপ; "মডারেটর" and "মোডারেটর" are মদরতর; "অ্যাডমিন" and "এডমিন" are অদমন.
const BANGLA_ALIKE: [RegExp, string][] = [
  [/্য/g, ''],
  [/[্ািীুূৃৄেৈোৌৗঁ়]/g, ''],
  [/[অআইঈউঊঋএঐওঔ]/g, 'অ'],
  [/[দডঢধ]/g, 'দ'],
  [/[শষস]/g, 'স'],
  [/[তটঠথৎ]/g, 'ত'],
  [/[পফ]/g, 'প'],
  [/[রড়ঢ়]/g, 'র'],
  [/[নণ]/g, 'ন'],
];
const BANGLA_RESERVED = ['দসমপ', 'মদরতর'];
const BANGLA_RESERVED_WORD = ['অদমন'];

function latinSkeleton(text: string): string {
  return [...text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()]
    .map((c) => LATIN_LOOKALIKES[c] ?? c)
    .join('')
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');
}

function banglaSkeleton(text: string): string {
  let s = text.normalize('NFC');
  for (const [from, to] of BANGLA_ALIKE) s = s.replace(from, to);
  return s.replace(/[^ঀ-৿]/g, '');
}

/**
 * The public name of a member (network step 2, B13): checkDisplayName's rules, and no name that
 * claims to be DeshMap itself or its moderators ("DeshMap", "দেশম্যাপ", "DeshMap AI", "moderator"
 * and close forms: case, spaces, accents, Bangla spellings and Latin look-alikes). Two people may
 * have the same name; this is not a uniqueness rule.
 */
export function checkPublicName(input: string): PublicNameCheck {
  const name = checkDisplayName(input);
  if (!name.ok) return name;
  const claims = (text: string, latinForms: string[], banglaForms: string[]) => {
    const latin = latinSkeleton(text);
    const bangla = banglaSkeleton(text);
    return latinForms.some((r) => latin.includes(r)) || banglaForms.some((r) => bangla.includes(r));
  };
  if (claims(name.text, LATIN_RESERVED, BANGLA_RESERVED)) return { ok: false, reason: 'reserved' };
  if (name.text.split(/[\s\p{P}]+/u).some((word) => claims(word, LATIN_RESERVED_WORD, BANGLA_RESERVED_WORD))) return { ok: false, reason: 'reserved' };
  return name;
}

/* ───────────── pins ───────────── */

/** A pin must be in Bangladesh (the country's box: islands included). */
export function pinInBangladesh(point: LngLat): boolean {
  return Number.isFinite(point[0]) && Number.isFinite(point[1]) && insideBBox(point, BANGLADESH_BBOX);
}

/** Metres between two points (haversine). For moderators: how far a pin or a photo is from the place. */
export function distanceMeters([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const r = 6_371_008.8;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Coordinates as stored: 6 decimals (about 10 cm) is more than any phone knows. */
export function roundCoord(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/* ───────────── photos ───────────── */

/** The tag a photo most likely has, from the work's stage; the contributor can change it. */
export function defaultPhotoTag(stage: StageKey): PhotoTag {
  if (stage === 'completed') return 'after';
  if (stage === 'under_way' || stage === 'overdue' || stage === 'completion_unpublished') return 'during';
  return 'before';
}

export type MediaAccess = 'public' | 'private' | 'none';

/**
 * Who may see one photo (CLAUDE.md: user content is invisible to everyone but its author and the
 * moderators until approved). `public` may be cached by anyone; `private` only by the viewer's own
 * browser; `none` is answered as if the photo did not exist.
 */
export function mediaAccess(m: { contributionStatus: ContributionStatus | null; removed: boolean; isAuthor: boolean; isAdmin: boolean }): MediaAccess {
  if (m.contributionStatus === 'approved' && !m.removed) return 'public';
  if (m.isAdmin) return 'private';
  // The author keeps seeing their own photo whatever became of it, except after they withdrew it.
  if (m.isAuthor && m.contributionStatus !== 'withdrawn') return 'private';
  return 'none';
}

/**
 * How long a browser may keep a photo. An approved photo can still be taken down (a face, a house
 * number: /api/admin/photo, moderation "remove"), so it is kept an hour and then asked about again,
 * never a year as "immutable" (review round 3). Never a shared cache: a copy at Cloudflare would be
 * handed to anyone, past the check that a request comes from DeshMap's own pages (card ND1).
 */
export function mediaCacheControl(access: MediaAccess): string {
  if (access !== 'public') return 'private, no-store';
  return 'private, max-age=3600, must-revalidate';
}

/** Reasons moderators pick from most often (each has words in the admin namespace); "other" means type one. */
export const REJECT_REASONS = ['not_this_work', 'unclear_photo', 'shows_people', 'personal_info', 'abusive', 'spam', 'duplicate', 'wrong_place'] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];
