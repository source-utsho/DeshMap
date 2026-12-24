// The account page's ways (network step 2, B17, B18; card C11): the plain rules the page follows,
// apart from React so they can be tested. The server decides again every time (src/lib/auth/ways.ts,
// removePasskey): these only keep the page from offering what would be refused.

import { toDigits } from '@/lib/format';
import type { Lang } from '@/lib/i18n/lang';
import { lineFor, type Line, type Problem, type Way } from './join-client';

export type WayKind = Way | 'facebook';

/** The last way in stays (PLAN §2 o): passkeys and ways are counted together. */
export function canRemove(passkeys: number, ways: number): boolean {
  return passkeys + ways >= 2;
}

/** Emails, numbers and Facebook together stop at `max` (MAX_WAYS); passkeys are not counted. */
export function canAddContact(ways: number, max: number): boolean {
  return ways < max;
}

/** The shortened form as the page shows it: a number in the language's digits, an email as stored. */
export function maskedFor(way: WayKind, masked: string | null, lang: Lang): string {
  if (!masked) return '';
  return way === 'mobile' ? toDigits(masked, lang) : masked;
}

/**
 * The accessible name of a remove button: what it does, then the way's kind, its shortened value
 * and the date it was added, so two ways that shorten alike are told apart (C15 item 31).
 */
export function wayLabel(action: string, parts: readonly string[]): string {
  return `${action}: ${parts.filter(Boolean).join(', ')}`;
}

/**
 * The line an answer of POST /api/auth/way/add shows. Whose address it is comes only after the
 * right code (`way_taken`); every answer before that is about the code, in the sheet's own words.
 */
export function addLineFor(problem: Problem, way: Way, lang: Lang, max: number): Line {
  switch (problem.type) {
    case 'way_taken':
      return { key: 'contrib.me.way.taken' };
    case 'already_added':
      return { key: 'contrib.me.way.already' };
    case 'too_many_ways':
      return { key: 'contrib.me.way.tooMany', values: { n: max } };
    case 'blocked':
      return { key: 'contrib.me.way.blocked' };
    case 'signed_out':
      return { key: 'contrib.me.way.signedOut' };
    case 'not_set_up':
      return { key: 'contrib.me.way.notSetUp' };
  }
  return lineFor('check', problem, way, lang);
}

/**
 * The `#join=` fragment a return from Facebook's screen brings to /me (src/app/auth/facebook/callback):
 * `done` is said as a toast, everything else as a line under the ways. `done` reads true both for
 * Facebook added here and for a member who signed in with it from /me's sheet.
 */
export function meBackOf(hash: string, max: number): { toast: Line } | { line: Line } | null {
  if (!hash.startsWith('#join=')) return null;
  switch (hash.slice('#join='.length)) {
    case 'done':
      return { toast: { key: 'contrib.me.way.added.facebook' } };
    case 'taken':
      return { line: { key: 'contrib.me.way.taken' } };
    case 'too_many':
      return { line: { key: 'contrib.me.way.tooMany', values: { n: max } } };
    case 'no':
      return { line: { key: 'contrib.me.way.fb.no' } };
    case 'refused':
      return { line: { key: 'contrib.me.way.fb.refused' } };
    case 'limited':
      return { line: { key: 'contrib.me.way.fb.limited' } };
    default:
      return { line: { key: 'contrib.me.way.fb.retry' } };
  }
}
