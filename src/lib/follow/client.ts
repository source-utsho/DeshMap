// Following from the browser: the device list (./device.ts) and, while it is kept on the server
// too (alerts on, or signed in), sending the changes there. Browser only.

import { useSyncExternalStore } from 'react';
import type { FollowListResponse, FollowOpsResponse } from './api';
import { readFollowState, serverFollowState, subscribeFollowState, updateFollowState } from './device';
import { addFollow, reconcile, removeFollow, type DeviceState, type FollowResult } from './state';
import type { FollowKind } from './types';

/** The device's follows, for React. Empty during server rendering and hydration. */
export function useFollowState(): DeviceState {
  return useSyncExternalStore(subscribeFollowState, readFollowState, serverFollowState);
}

const hydrated = () => () => {};
/** False while the page shows the server's HTML (no device list yet), true once it runs. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    hydrated,
    () => true,
    () => false,
  );
}

export function followItem(kind: FollowKind, id: string): FollowResult['outcome'] {
  let outcome: FollowResult['outcome'] = 'invalid';
  updateFollowState((state) => {
    const result = addFollow(state, kind, id, new Date());
    outcome = result.outcome;
    return result.state;
  });
  void flushFollows();
  return outcome;
}

export function unfollowItem(kind: FollowKind, id: string): void {
  updateFollowState((state) => removeFollow(state, kind, id, new Date()));
  void flushFollows();
}

let flushing: Promise<boolean> | null = null;

/**
 * Sends the changes waiting for the server, if the list is kept there. Resolves true when nothing
 * is left waiting. A failure (offline, server down) leaves them queued for the next try.
 */
export function flushFollows(): Promise<boolean> {
  if (flushing) return flushing.then(() => flushFollows());
  const state = readFollowState();
  if (!state.sync || state.pending.length === 0) return Promise.resolve(true);
  flushing = (async () => {
    const ops = state.pending.slice(0, 200);
    try {
      const response = await fetch('/api/follow', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ops }),
      });
      if (!response.ok) return false;
      const answer = (await response.json()) as FollowOpsResponse;
      updateFollowState((now) => reconcile(now, answer.items, ops.length, new Date()));
      return readFollowState().pending.length === 0;
    } catch {
      return false;
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** The server's view of this device's list (GET /api/follow), or null when it cannot be reached. */
export async function serverFollows(): Promise<FollowListResponse | null> {
  try {
    const response = await fetch('/api/follow', { cache: 'no-store' });
    return response.ok ? ((await response.json()) as FollowListResponse) : null;
  } catch {
    return null;
  }
}
