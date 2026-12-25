// What can be followed and how a follow is written down (docs/SPEC.md §9). Pure; safe in the
// browser, the server and the worker.

import { isPlaceId, parseNumericId } from '../ids';
import { parseRecordId } from '../ids/record';

export const FOLLOW_KINDS = ['place', 'work', 'firm', 'office'] as const;
export type FollowKind = (typeof FOLLOW_KINDS)[number];

/** One thing followed: a place id ("U-166"), the work's record id ("T-1048576"), a firm or office id. */
export interface FollowItem {
  kind: FollowKind;
  id: string;
  /** When it was followed (ISO). */
  since: string;
}

/** More than anyone reads; it also bounds what one device can ask the server to watch. */
export const MAX_FOLLOWS = 200;

export function isFollowKind(value: unknown): value is FollowKind {
  return typeof value === 'string' && (FOLLOW_KINDS as readonly string[]).includes(value);
}

/**
 * The canonical form of a followed id, or null when it is not one of its kind. Everything that
 * reaches storage, the server or a query goes through here.
 */
export function normaliseFollowId(kind: FollowKind, id: unknown): string | null {
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return null;
  switch (kind) {
    case 'place':
      return isPlaceId(id) ? id : null;
    case 'work':
      return parseRecordId(id)?.id ?? null;
    case 'firm':
    case 'office':
      return parseNumericId(id);
  }
}

/** "place:U-166": the key of a follow in maps and sets. */
export function followKey(kind: FollowKind, id: string): string {
  return `${kind}:${id}`;
}

export function parseFollowKey(key: string): { kind: FollowKind; id: string } | null {
  const colon = key.indexOf(':');
  if (colon < 0) return null;
  const kind = key.slice(0, colon);
  if (!isFollowKind(kind)) return null;
  const id = normaliseFollowId(kind, key.slice(colon + 1));
  return id ? { kind, id } : null;
}

/** A change to the list of follows, as the device queues it for the server. */
export interface FollowOp {
  op: 'add' | 'remove';
  kind: FollowKind;
  id: string;
  /** When the change was made on the device (ISO). */
  at: string;
  /**
   * The device's whole list sent again when it starts keeping it on the server (state.ts
   * startSync), not a tap: it never makes a follow "Keep my area where I am" made automatic into
   * the member's own (store.ts byHand; C15 item 39).
   */
  resend?: true;
}
