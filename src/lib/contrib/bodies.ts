// What the browser sends to the contribution and moderation routes (zod schemas). Server-side only
// in practice: the rules the pages share are in ./rules.ts, without zod.

import { z } from 'zod';
import { CONFIRM_ANSWERS, isPlaceKey, PIN_HERE_MAX_ACCURACY_METRES } from './confirm';
import { isAreaPlaceId, isOpenReportId, isRoadCode, OPEN_POSITION_MAX_ACCURACY_METRES } from './open-report';
import { PHOTO_SHOWS } from './photo-shows';
import { cleanLine, MAX_PHOTOS, MAX_REASON_LETTERS, MAX_REPORT_CODEPOINTS, PHOTO_TAGS, REPORT_CATEGORIES } from './rules';

const recordIdField = z.string().min(3).max(60);

export const pinBody = z.object({
  kind: z.literal('pin'),
  recordId: recordIdField,
  lng: z.number().finite(),
  lat: z.number().finite(),
  zoom: z.number().finite().min(0).max(24),
  // "Pin it here" (docs/DESIGN.md "Capture and Find it"): the phone's own position, sent because the
  // person turned the switch on; how sure the phone was of it, in metres.
  accuracy: z.number().finite().min(0).max(PIN_HERE_MAX_ACCURACY_METRES).optional(),
});

/** "Is this the site?" (docs/LOCATE.md method 8): only the answer and which site; never a position. */
export const confirmBody = z.object({
  kind: z.literal('confirm'),
  recordId: recordIdField,
  placeKey: z.string().refine(isPlaceKey, 'Not a site key.'),
  answer: z.enum(CONFIRM_ANSWERS),
});

const photoList = z
  .array(z.object({ mediaId: z.string().regex(/^[A-Za-z0-9_-]{22}$/), tag: z.enum(PHOTO_TAGS) }))
  .min(1)
  .max(MAX_PHOTOS)
  .refine((list) => new Set(list.map((p) => p.mediaId)).size === list.length, 'Each photo once.');

export const photosBody = z.object({
  kind: z.literal('photos'),
  recordId: recordIdField,
  photos: photoList,
  // What the person tapped the photo shows (the capture flow; optional): moderators only.
  shows: z.enum(PHOTO_SHOWS).nullish(),
});

export const reportBody = z.object({
  kind: z.literal('report'),
  recordId: recordIdField,
  category: z.enum(REPORT_CATEGORIES),
  // Measured again after cleaning; this only keeps absurd bodies out early.
  text: z.string().max(MAX_REPORT_CODEPOINTS * 2),
});

/**
 * An open report (src/lib/contrib/open-report.ts): photos of no work, with what they show (required)
 * and where the phone was: its union, pourashava or city corporation, and its road when it was on
 * one. The exact position only when the person attached it (moderators only).
 */
export const openBody = z.object({
  kind: z.literal('open'),
  photos: photoList,
  shows: z.enum(PHOTO_SHOWS),
  placeId: z.string().refine(isAreaPlaceId, 'Not a union, pourashava or city corporation.'),
  roadCode: z.string().refine(isRoadCode, 'Not a road code.').nullish(),
  position: z
    .object({ lng: z.number().finite(), lat: z.number().finite(), accuracy: z.number().finite().min(0).max(OPEN_POSITION_MAX_ACCURACY_METRES) })
    .nullish(),
});

/** "This is work X" about an approved open report (src/lib/contrib/answer.ts): only which report and which work. */
export const answerBody = z.object({
  kind: z.literal('answer'),
  openReportId: z.string().refine(isOpenReportId, 'Not a report number.'),
  recordId: recordIdField,
});

export const contributionBody = z.discriminatedUnion('kind', [pinBody, photosBody, reportBody, confirmBody, openBody, answerBody]);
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

