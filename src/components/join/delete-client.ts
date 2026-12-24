// The browser side of deleting an account on /me (network step 2, B19, B20; card C12 part b): what
// each answer of POST /api/auth/account/delete says, and the fragment /me is reopened with after a
// deletion. Pure; tested beside it.
//
// One rule runs through the lines: "nothing was deleted" is said only when the server refused
// before deleting (signed out, not DeshMap's own page, too many tries, no connection at all). A
// connection that broke on the way, or a server error, may come after the deletion was made, so
// those lines never claim it was not.

import type { Line } from './join-client';

/** /me is opened again with this after a deletion, so the signed-out page can say it was done. */
export const DELETED_HASH = '#account-deleted';

export const deletedBack = (hash: string): boolean => hash === DELETED_HASH;

/**
 * The line for an answer that is not 200. `afterBreak`: the try before this one broke on the way,
 * so a 401 now most probably means that try deleted the account (and signed this browser out).
 */
export function deleteLineFor(code: string, afterBreak: boolean): Line {
  switch (code) {
    case 'signed_out':
      return { key: afterBreak ? 'join.delete.error.signed_out.after' : 'join.delete.error.signed_out' };
    case 'not_own_page':
    case 'forbidden':
      return { key: 'join.delete.error.forbidden' };
    case 'rate_limited':
      return { key: 'join.delete.error.rate_limited' };
    case 'offline':
      return { key: 'join.delete.error.offline' };
    case 'network':
      return { key: 'join.delete.error.network' };
    default:
      return { key: 'join.delete.error.generic' };
  }
}
