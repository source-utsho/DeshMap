// How deep a list may be scrolled (card ND1, owner 24 Dec 2026: nobody may collect the data from
// DeshMap). A cursor (./cursor.ts) says where the last page ended; a sealed cursor also says how
// many pages the list has shown, signed, so a script cannot forge one that starts on page 11 or
// read a firm's list with a cursor from an office's. A person sees a place's newest works and
// narrows the place or the filters for more; nobody walks a whole list through /api/feed.

import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { hmacSecret } from '../security/hmac-secret';

/** Pages of one list a visitor can scroll to (20 cards each: 200 works). The first view counts as page 1. */
export const MAX_FEED_PAGES = 10;
/** The whole country's lists, the stories pane's first view: half as deep (100 works a section). */
export const MAX_FEED_PAGES_COUNTRY = 5;

/** The deepest a list may go: the country's feed is the one that holds everything. */
export function maxFeedPages(scope: string): number {
  return scope.startsWith('place:BD:') ? MAX_FEED_PAGES_COUNTRY : MAX_FEED_PAGES;
}

function signature(scope: string, depth: number, raw: string): string {
  // Its own label, so a cursor signature can never be passed off as another signed value of the site.
  const key = hmacSecret();
  return createHmac('sha256', key).update(`feed-cursor\n${scope}\n${depth}\n${raw}`).digest('base64url').slice(0, 22);
}

/**
 * The cursor for the page after page `depth` of the list `scope`, or null when that page would be
 * past maxFeedPages (the list ends there, for everyone).
 */
export function sealCursor(raw: string | null, scope: string, depth: number): string | null {
  if (raw === null || depth >= maxFeedPages(scope)) return null;
  return `${raw}.${depth}.${signature(scope, depth, raw)}`;
}

/**
 * The raw cursor and how many pages were shown before it; null for a forged, edited or foreign
 * cursor, or one past the list's depth.
 */
export function openCursor(text: string | null | undefined, scope: string): { raw: string; depth: number } | null {
  const m = text ? /^([A-Za-z0-9_-]{1,200})\.(\d{1,2})\.([A-Za-z0-9_-]{22})$/.exec(text) : null;
  if (!m) return null;
  const [, raw, d, sig] = m;
  const depth = Number(d);
  if (depth < 1 || depth >= maxFeedPages(scope)) return null;
  const want = Buffer.from(signature(scope, depth, raw!));
  const got = Buffer.from(sig!);
  return want.length === got.length && timingSafeEqual(want, got) ? { raw: raw!, depth } : null;
}
