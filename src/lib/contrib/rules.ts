// The rules of citizens' contributions (docs/SPEC.md §8), in one place for the server, the browser
// and the tests: what may be sent, how text is cleaned, how many photos, how big, who may see a
// photo. Pure functions; safe in the browser (no server imports).

import { z } from 'zod';
import type { StageKey } from '../i18n';
import { BANGLADESH_BBOX, insideBBox, type LngLat } from '../map/config';

export const CONTRIBUTION_KINDS = ['pin', 'photos', 'report'] as const;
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
/** Pixels in a photo we will decode at all (a 50-megapixel phone camera is 8,160 × 6,120). */
export const MAX_UPLOAD_PIXELS = 60_000_000;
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

/* ───────────── what the browser sends ───────────── */

const recordIdField = z.string().min(3).max(60);

export const pinBody = z.object({
  kind: z.literal('pin'),
  recordId: recordIdField,
  lng: z.number().finite(),
  lat: z.number().finite(),
  zoom: z.number().finite().min(0).max(24),
});

export const photosBody = z.object({
  kind: z.literal('photos'),
  recordId: recordIdField,
  photos: z
    .array(z.object({ mediaId: z.string().regex(/^[A-Za-z0-9_-]{22}$/), tag: z.enum(PHOTO_TAGS) }))
    .min(1)
    .max(MAX_PHOTOS)
    .refine((list) => new Set(list.map((p) => p.mediaId)).size === list.length, 'Each photo once.'),
});

export const reportBody = z.object({
  kind: z.literal('report'),
  recordId: recordIdField,
  category: z.enum(REPORT_CATEGORIES),
  // Measured again after cleaning; this only keeps absurd bodies out early.
  text: z.string().max(MAX_REPORT_CODEPOINTS * 2),
});

export const contributionBody = z.discriminatedUnion('kind', [pinBody, photosBody, reportBody]);
export type ContributionBody = z.infer<typeof contributionBody>;

/** Moderator actions on a contribution. A reason is required for anything but approval. */
export const moderationBody = z
  .object({
    contributionId: z.string().regex(/^[1-9]\d{0,15}$/),
    action: z.enum(['approve', 'reject', 'remove']),
    reason: z.string().max(MAX_REASON_LETTERS * 4).optional(),
  })
  .refine((b) => b.action === 'approve' || cleanLine(b.reason ?? '').length > 0, { message: 'A reason is needed.', path: ['reason'] });

export const photoModerationBody = z.object({
  mediaId: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  reason: z.string().min(1).max(MAX_REASON_LETTERS * 4),
});

export const blockBody = z.object({
  identityId: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  action: z.enum(['block', 'unblock']),
  reason: z.string().max(MAX_REASON_LETTERS * 4).optional(),
});

/** Reasons moderators pick from most often (each has words in the admin namespace); "other" means type one. */
export const REJECT_REASONS = ['not_this_work', 'unclear_photo', 'shows_people', 'personal_info', 'abusive', 'spam', 'duplicate', 'wrong_place'] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];
