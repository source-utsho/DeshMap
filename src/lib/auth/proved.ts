// How a way was proved (network step 2, card C16 A1, review M1; app.account_way.proved_by, migration
// 162). The `screen` sender shows the code on the screen and `file` writes it to a folder: a right
// code from either proves only that someone typed it, not that they hold the address. Only a code a
// real sender carried to the address (Postmark, Alpha SMS) proves the holder, so the first such code
// takes the address back from a way that was only claimed. Facebook proves itself. No database here:
// the rules are unit-tested alone (proved.test.ts); ways.ts applies them.

import type { Way } from './contact';

/** The senders that carry a code to whoever holds the address. */
export const REAL_CODE_SENDERS = ['postmark', 'alphasms'] as const;

/** What a proof's sender is written as: a lower-case word, as the column's check allows. */
const WORD = /^[a-z]{1,16}$/;

export function isRealCodeSender(transport: string | null | undefined): boolean {
  return typeof transport === 'string' && (REAL_CODE_SENDERS as readonly string[]).includes(transport);
}

/**
 * A way its holder never proved: an email or number proved by `screen`, `file` or nothing recorded
 * (made before migration 162, when only those senders ran). A Facebook way is never one: Facebook
 * said yes to it, whenever it was made.
 */
export function provedWeakly(way: Way, provedBy: string | null | undefined): boolean {
  return way !== 'facebook' && !isRealCodeSender(provedBy);
}

/** A proof by `by` takes the address from a way proved by `rowProvedBy`: a real code over a claim. */
export function takesBack(way: Way, rowProvedBy: string | null | undefined, by: string | null | undefined): boolean {
  return isRealCodeSender(by) && provedWeakly(way, rowProvedBy);
}

/**
 * Whether a join proof may sign in to the account that holds its way (join/finish when the way was
 * taken meanwhile): not when the proof was only a claim and the way was really proved, as by its
 * holder after a sender changed while the proof's 15 minutes ran.
 */
export function maySignInByProof(way: Way, rowProvedBy: string | null | undefined, proofBy: string | null | undefined): boolean {
  return !(provedWeakly(way, proofBy) && !provedWeakly(way, rowProvedBy));
}

/**
 * What a join proof says proved it. A proof made before it said so (no value) is `screen`-grade,
 * never real; a value that is not a plain word is null, and the proof is then not read at all.
 */
export function provedBy(value: unknown): string | null {
  if (value === undefined || value === null) return 'screen';
  return typeof value === 'string' && WORD.test(value) ? value : null;
}
