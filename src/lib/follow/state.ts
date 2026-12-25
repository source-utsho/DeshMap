// The list of follows as a device keeps it, and every change to it as a pure function, so the rules
// are tested without a browser (state.test.ts). src/lib/follow/device.ts keeps it in localStorage.

import { followKey, isFollowKind, MAX_FOLLOWS, normaliseFollowId, type FollowItem, type FollowKind, type FollowOp } from './types';

/** What the device remembers of an item from the last visit to /following (src/lib/follow/news.ts). */
export interface Seen {
  /** When the item was last looked at (ISO). */
  at: string;
  /** A work: its stage then. */
  stage?: string;
  /** A place: its open tenders then; a firm: its recent contracts (record ids). */
  ids?: string[];
  /** Items found new on that visit, still marked new until `freshUntil`, so a reload does not lose them. */
  fresh?: string[];
  freshStage?: { from: string; to: string };
  freshUntil?: string;
}

export interface DeviceState {
  v: 1;
  /** Newest first. */
  items: FollowItem[];
  /** By followKey(). */
  seen: Record<string, Seen>;
  /** True while the list is kept on the server too (alerts on, or signed in). */
  sync: boolean;
  /** Changes not yet confirmed by the server, oldest first (only while `sync`). */
  pending: FollowOp[];
  /** The last time /following was opened (ISO). */
  lastVisit: string | null;
}

export const EMPTY_STATE: DeviceState = Object.freeze({ v: 1, items: [], seen: {}, sync: false, pending: [], lastVisit: null }) as DeviceState;

/** How many unconfirmed changes are kept: more than a person makes offline, and bounded. */
const MAX_PENDING = 400;

export function isFollowing(state: DeviceState, kind: FollowKind, id: string): boolean {
  return state.items.some((i) => i.kind === kind && i.id === id);
}

export type FollowResult = { state: DeviceState; outcome: 'added' | 'exists' | 'full' | 'invalid' };

export function addFollow(state: DeviceState, kind: FollowKind, rawId: string, now: Date): FollowResult {
  const id = normaliseFollowId(kind, rawId);
  if (!id) return { state, outcome: 'invalid' };
  if (isFollowing(state, kind, id)) return { state, outcome: 'exists' };
  if (state.items.length >= MAX_FOLLOWS) return { state, outcome: 'full' };
  const at = now.toISOString();
  return {
    outcome: 'added',
    state: {
      ...state,
      items: [{ kind, id, since: at }, ...state.items],
      pending: state.sync ? queue(state.pending, { op: 'add', kind, id, at }) : state.pending,
    },
  };
}

export function removeFollow(state: DeviceState, kind: FollowKind, rawId: string, now: Date): DeviceState {
  const id = normaliseFollowId(kind, rawId);
  if (!id || !isFollowing(state, kind, id)) return state;
  const gone = followKey(kind, id);
  const seen = Object.fromEntries(Object.entries(state.seen).filter(([key]) => key !== gone));
  return {
    ...state,
    items: state.items.filter((i) => !(i.kind === kind && i.id === id)),
    seen,
    pending: state.sync ? queue(state.pending, { op: 'remove', kind, id, at: now.toISOString() }) : state.pending,
  };
}

/** A later change to the same item replaces an earlier one still waiting: only the last one matters. */
function queue(pending: FollowOp[], op: FollowOp): FollowOp[] {
  const rest = pending.filter((p) => !(p.kind === op.kind && p.id === op.id));
  return [...rest, op].slice(-MAX_PENDING);
}

/**
 * Starts keeping the list on the server: every item is sent once (the server adds what it does not
 * have; it removes nothing), then changes as they happen. Those adds are marked `resend`: they are
 * the list sent again, not taps, so a device signing out and in again never turns an automatic
 * follow ("Keep my area where I am") into the member's own (C15 item 39). A later tap on the same
 * item replaces its re-send (queue), unmarked.
 */
export function startSync(state: DeviceState, now: Date): DeviceState {
  if (state.sync) return state;
  const at = now.toISOString();
  return { ...state, sync: true, pending: state.items.map((i) => ({ op: 'add' as const, kind: i.kind, id: i.id, at, resend: true as const })).reverse() };
}

export function stopSync(state: DeviceState): DeviceState {
  return { ...state, sync: false, pending: [] };
}

/**
 * The server confirmed the first `confirmed` pending changes and answered with its list. The server's
 * list wins (another device of the same account may have changed it), then the changes made on this
 * device since the request left are applied again on top.
 */
export function reconcile(state: DeviceState, serverItems: FollowItem[], confirmed: number, now: Date): DeviceState {
  const stillPending = state.pending.slice(confirmed);
  const ownSince = new Map(state.items.map((i) => [followKey(i.kind, i.id), i.since]));
  let next: DeviceState = {
    ...state,
    items: serverItems.slice(0, MAX_FOLLOWS).map((i) => ({ ...i, since: ownSince.get(followKey(i.kind, i.id)) ?? i.since })),
    pending: [],
    sync: true,
  };
  for (const op of stillPending) {
    next = op.op === 'add' ? addFollow(next, op.kind, op.id, new Date(op.at)).state : removeFollow(next, op.kind, op.id, now);
  }
  const keys = new Set(next.items.map((i) => followKey(i.kind, i.id)));
  const seen = Object.fromEntries(Object.entries(next.seen).filter(([key]) => keys.has(key)));
  return { ...next, seen, pending: stillPending };
}

/** Reads whatever was stored, keeping only what is well formed: storage is user-controlled. */
export function parseState(raw: string | null): DeviceState {
  if (!raw) return EMPTY_STATE;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return EMPTY_STATE;
  }
  if (!data || typeof data !== 'object' || (data as { v?: unknown }).v !== 1) return EMPTY_STATE;
  const d = data as Partial<Record<keyof DeviceState, unknown>>;
  const items: FollowItem[] = [];
  const keys = new Set<string>();
  for (const it of Array.isArray(d.items) ? d.items : []) {
    if (!it || typeof it !== 'object') continue;
    const { kind, id, since } = it as Record<string, unknown>;
    if (!isFollowKind(kind)) continue;
    const norm = normaliseFollowId(kind, id);
    if (!norm || keys.has(followKey(kind, norm))) continue;
    keys.add(followKey(kind, norm));
    items.push({ kind, id: norm, since: typeof since === 'string' && !Number.isNaN(Date.parse(since)) ? since : new Date(0).toISOString() });
    if (items.length >= MAX_FOLLOWS) break;
  }
  const seen: Record<string, Seen> = {};
  if (d.seen && typeof d.seen === 'object') {
    for (const [key, value] of Object.entries(d.seen as Record<string, unknown>)) {
      if (keys.has(key) && value && typeof value === 'object' && typeof (value as Seen).at === 'string') seen[key] = value as Seen;
    }
  }
  const pending: FollowOp[] = [];
  for (const p of Array.isArray(d.pending) ? d.pending : []) {
    if (!p || typeof p !== 'object') continue;
    const { op, kind, id, at, resend } = p as Record<string, unknown>;
    if ((op !== 'add' && op !== 'remove') || !isFollowKind(kind) || typeof at !== 'string') continue;
    const norm = normaliseFollowId(kind, id);
    if (norm) pending.push(resend === true ? { op, kind, id: norm, at, resend } : { op, kind, id: norm, at });
  }
  return {
    v: 1,
    items,
    seen,
    sync: d.sync === true,
    pending: d.sync === true ? pending.slice(-MAX_PENDING) : [],
    lastVisit: typeof d.lastVisit === 'string' ? d.lastVisit : null,
  };
}
