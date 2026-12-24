// The browser side of deleting an account on /me (network step 2, B19, B20; card C12 part b): what
// each answer of POST /api/auth/account/delete says, and the fragment /me is reopened with after a
// deletion. Pure; tested beside it.
//
// One rule runs through the lines: "nothing was deleted" is said only when the server refused
// before deleting (signed out, not DeshMap's own page, too many tries, no connection at all), and
// only while no earlier try in the same panel was left unclear. A connection that broke on the way,
// or a server error, may come after the deletion was made: those lines never claim it was not, and
// from then on the refusals say it is not known (fix round of C12b, point 1).

import type { Line } from './join-client';

/** /me is opened again with this after a deletion, so the signed-out page can say it was done. */
export const DELETED_HASH = '#account-deleted';

export const deletedBack = (hash: string): boolean => hash === DELETED_HASH;

/** The answers given before deleteAccount runs: each of them is known to have deleted nothing. */
const REFUSED_BEFORE = new Set(['signed_out', 'not_own_page', 'forbidden', 'rate_limited', 'offline']);

/** True when an answer leaves it unclear whether the account was deleted (it may have been). */
export const leftUnclear = (code: string): boolean => !REFUSED_BEFORE.has(code);

/**
 * The line for an answer that is not 200. `afterBreak`: an earlier try in this panel was left
 * unclear (`leftUnclear`), so it may have deleted the account: a 401 now most probably means it did
 * (and signed this browser out), and no other refusal may say nothing was deleted.
 */
export function deleteLineFor(code: string, afterBreak: boolean): Line {
  switch (code) {
    case 'signed_out':
      return { key: afterBreak ? 'join.delete.error.signed_out.after' : 'join.delete.error.signed_out' };
    case 'not_own_page':
    case 'forbidden':
      return { key: afterBreak ? 'join.delete.error.unknown' : 'join.delete.error.forbidden' };
    case 'rate_limited':
      return { key: afterBreak ? 'join.delete.error.unknown' : 'join.delete.error.rate_limited' };
    case 'offline':
      return { key: afterBreak ? 'join.delete.error.unknown' : 'join.delete.error.offline' };
    case 'network':
      return { key: 'join.delete.error.network' };
    default:
      return { key: 'join.delete.error.generic' };
  }
}

// The done line is shown only when this browser really just deleted an account (fix round, point
// 3): a crafted /me#account-deleted must not tell a visitor that "your account" was deleted. The
// panel sets a one-time flag in sessionStorage before the reload; the stub reads and removes it.
// With storage unavailable the stub cannot tell, so it says only "if you had an account here".

export const JUST_DELETED_KEY = 'dm-account-deleted';

type FlagStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const sessionStore = (): FlagStore | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/** Sets the flag; false when storage cannot be used. */
export function markJustDeleted(store: FlagStore | null = sessionStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(JUST_DELETED_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/** Reads and removes the flag: 'unknown' when storage cannot be used. */
export function takeJustDeleted(store: FlagStore | null = sessionStore()): 'yes' | 'no' | 'unknown' {
  try {
    if (!store) return 'unknown';
    const value = store.getItem(JUST_DELETED_KEY);
    store.removeItem(JUST_DELETED_KEY);
    return value === null ? 'no' : 'yes';
  } catch {
    return 'unknown';
  }
}

/** Which done line the signed-out stub shows: the plain one, the careful one, or none. */
export function doneLineFor(hash: string, flag: 'yes' | 'no' | 'unknown'): 'done' | 'maybe' | null {
  if (!deletedBack(hash)) return null;
  return flag === 'yes' ? 'done' : flag === 'unknown' ? 'maybe' : null;
}
