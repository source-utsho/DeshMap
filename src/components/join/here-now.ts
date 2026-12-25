// "Keep my area where I am" in the browser (network step 2, SPEC B31, B34, B35; PLAN §2 n). Loaded
// only for a signed-in member whose toggle is on (Panes imports it on demand, so not a byte of it is
// in a visitor's first load). While the page is open and visible it reads the phone's position once
// a minute, low power, and sends it to
// /api/auth/position (use 'here') once the phone has moved 250 m from the last point sent. It never
// asks for permission (a fix is read only when the browser says it is already granted), never runs
// in the background or while the tab is hidden, starts no high-accuracy watch, and stops at once
// when the toggle is turned off or the member signs out (the server answers 409 or 401).
//
// No tab sends after "keep" is off, after sign-out or after deletion (CLAUDE.md; card C15 item 37):
// those say a bare "stop" to every tab (here-stop.ts), which this sender listens for; where the
// browser has no BroadcastChannel, or the tab was hidden or asleep, the sender first asks the
// switch's state (GET /api/auth/here, no position in it) and reads nothing unless it is still on.
// It also asks just before every send, so a second device (which no message reaches) stops too.
//
// The toggle's screen (C9 part b) calls `turnHere`, `sendHere` and `stopHereNow`.

import type { LastPlace } from '@/lib/map/last-place';
import { broadcastHereStop, HERE_CHANNEL, HERE_STOP } from './here-stop';

/** Metres the phone must move from the last point sent before the next one goes. */
export const MOVE_M = 250;
/** At most one position a minute, and one read of the phone's position a minute. */
export const EVERY_MS = 60_000;
/** More than this between two reads (a phone asleep: a hidden tab's timers do not run) = ask first. */
export const STALE_MS = 3 * 60_000;
/** The server refuses a fix coarser than this (src/lib/auth/position.ts). */
export const COARSEST_M = 2_000;
/** The event every change of state is announced with (`detail`: a HereEvent). */
export const HERE_EVENT = 'dm-here-now';

export interface Fix {
  lng: number;
  lat: number;
}
export interface Sent extends Fix {
  at: number;
}

/** Metres between two points (haversine; plenty for 250 m). */
function metres(a: Fix, b: Fix): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The first fix of an opening goes; then one only when both 250 m and a minute have passed. */
export function shouldSend(last: Sent | null, fix: Fix, now: number): boolean {
  if (!last) return true;
  return now - last.at >= EVERY_MS && metres(last, fix) >= MOVE_M;
}

/** A fix the server would take: finite and no coarser than 2,000 m. */
export function usable(fix: Fix & { accuracy: number }): boolean {
  return Number.isFinite(fix.lng) && Number.isFinite(fix.lat) && Number.isFinite(fix.accuracy) && fix.accuracy <= COARSEST_M;
}

/** What sending a position came to. */
export type HereAnswer =
  | { kind: 'place'; place: LastPlace; followed: boolean }
  /** The toggle is off on the server (409 here_off). */
  | { kind: 'off' }
  | { kind: 'signed_out' }
  | { kind: 'blocked' }
  /** Refused for the point itself: outside Bangladesh, too coarse, too old (422), or too many (429). */
  | { kind: 'refused'; reason: string }
  /** No answer (offline): nothing was kept, the next tick tries again. */
  | { kind: 'network' };

export type HereEvent = { state: 'place'; place: LastPlace } | { state: 'stopped' };

// The last point sent in this page's life: a reload sends one fresh fix, then only on moving.
let last: Sent | null = null;

async function post(path: string, body: unknown): Promise<Response | null> {
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
}

async function reason(r: Response): Promise<string> {
  const body = (await r.json().catch(() => null)) as { type?: unknown } | null;
  return typeof body?.type === 'string' ? body.type : String(r.status);
}

/**
 * Sends one position for "here now". The toggle's screen calls it with the fix it read when the
 * member turned the toggle on (after `turnHere(true)`); the sender below calls it on moving.
 */
export async function sendHere(position: GeolocationPosition, now = Date.now()): Promise<HereAnswer> {
  const { latitude: lat, longitude: lng, accuracy } = position.coords;
  if (!usable({ lng, lat, accuracy })) return { kind: 'refused', reason: 'too_coarse' };
  const r = await post('/api/auth/position', { lat, lng, accuracy, at: position.timestamp, use: 'here' });
  if (!r) return { kind: 'network' };
  if (r.ok) {
    last = { lng, lat, at: now };
    const body = (await r.json()) as { here: LastPlace; followed: boolean };
    announce({ state: 'place', place: body.here });
    return { kind: 'place', place: body.here, followed: body.followed };
  }
  if (r.status === 401) return { kind: 'signed_out' };
  if (r.status === 403) return { kind: 'blocked' };
  if (r.status === 409) return { kind: 'off' };
  // Refused for the point or the pace: counts as sent, so the same point is not tried every minute.
  last = { lng, lat, at: now };
  return { kind: 'refused', reason: await reason(r) };
}

/** What turning the toggle on or off came to. */
export type TurnAnswer =
  | { kind: 'on' }
  | { kind: 'off'; deleted: boolean }
  | { kind: 'signed_out' }
  | { kind: 'blocked' }
  | { kind: 'refused'; reason: string }
  | { kind: 'network' };

/**
 * Turns "Keep my area where I am" on or off (POST /api/auth/here). Off deletes the stored position
 * on the server in the same request, and stops the sender here at once, whatever the answer.
 */
export async function turnHere(on: boolean): Promise<TurnAnswer> {
  if (!on) stopHereNow();
  const r = await post('/api/auth/here', { on });
  if (!r) return { kind: 'network' };
  if (r.ok) {
    const body = (await r.json()) as { on: boolean; deleted?: boolean };
    if (!body.on) last = null;
    return body.on ? { kind: 'on' } : { kind: 'off', deleted: body.deleted === true };
  }
  if (r.status === 401) return { kind: 'signed_out' };
  if (r.status === 403 && (await reason(r)) === 'blocked') return { kind: 'blocked' };
  return { kind: 'refused', reason: await reason(r) };
}

function announce(detail: HereEvent): void {
  window.dispatchEvent(new CustomEvent<HereEvent>(HERE_EVENT, { detail }));
}

/**
 * Whether "keep" is still on for the member signed in here (GET /api/auth/here): false when off,
 * signed out, blocked or the address is gone; null when there was no answer (try at the next tick).
 */
async function stillOn(): Promise<boolean | null> {
  const r = await fetch('/api/auth/here', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
  if (!r) return null;
  if (!r.ok) return r.status >= 500 ? null : false;
  const body = (await r.json().catch(() => null)) as { on?: unknown } | null;
  return body ? body.on === true : null;
}

/** Whether the browser already lets DeshMap read the position. Never asks; unknown counts as no. */
async function granted(): Promise<boolean> {
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' });
    return status?.state === 'granted';
  } catch {
    return false;
  }
}

/**
 * One low-power read a minute (no high accuracy asked for); null when there is none. A fresh one:
 * a fix the browser kept from before could be from where the phone was a minute ago.
 */
function readFix(): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
      enableHighAccuracy: false,
      maximumAge: 0,
      timeout: 20_000,
    });
  });
}

const running = new Set<() => void>();

export interface HereNowOptions {
  /** A position was kept and its place is now "here now". */
  onPlace(place: LastPlace): void;
}

/**
 * Starts sending while the page is open and visible; returns the function that stops it. Stops
 * itself when the server says the toggle is off, the member signed out or is blocked.
 */
export function startHereNow(options: HereNowOptions): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let busy = false;
  // A tab started hidden, or hidden since, asks the switch before its next read.
  let wasHidden = document.hidden;
  let lastEnd = Date.now();
  let channel: BroadcastChannel | null = null;
  try {
    channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(HERE_CHANNEL) : null;
  } catch {
    channel = null;
  }
  if (channel) channel.onmessage = (event: MessageEvent) => void (event.data === HERE_STOP && stop());

  const tick = async () => {
    if (stopped || busy || document.hidden) return;
    busy = true;
    try {
      if (!(await granted())) return;
      if (!channel || wasHidden || Date.now() - lastEnd > STALE_MS) {
        const on = await stillOn();
        if (stopped) return;
        if (on === false) return stop();
        if (on === null) return;
        wasHidden = false;
      }
      const position = await readFix();
      // Hidden or stopped while the phone was reading: a late fix is dropped.
      if (!position || stopped || document.hidden) return;
      const fix = { lng: position.coords.longitude, lat: position.coords.latitude, accuracy: position.coords.accuracy };
      if (!usable(fix) || !shouldSend(last, fix, Date.now())) return;
      // Just before every send, in every tab: "keep" may have been turned off on another device,
      // which no message reaches. Anything but "still on" (off, signed out, gone, no answer) stops
      // the sender and sends nothing (C15 fix round, point 1).
      const on = await stillOn();
      if (stopped || document.hidden) return;
      if (on !== true) return stop();
      const answer = await sendHere(position);
      if (stopped) return;
      if (answer.kind === 'place') options.onPlace(answer.place);
      else if (answer.kind === 'off' || answer.kind === 'signed_out' || answer.kind === 'blocked') stop();
    } finally {
      busy = false;
      lastEnd = Date.now();
    }
  };

  // The next read is a minute after the last one ended (not on a fixed beat): a position sent at the
  // end of one read is then always a full minute old at the next, so moving never waits two minutes.
  const loop = async () => {
    timer = null;
    await tick();
    if (!stopped && !document.hidden && timer === null) timer = setTimeout(() => void loop(), EVERY_MS);
  };
  const run = () => {
    if (timer === null && !busy) void loop();
  };
  const pause = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const onVisibility = () => {
    if (!document.hidden) return run();
    wasHidden = true;
    pause();
  };

  function stop() {
    if (stopped) return;
    stopped = true;
    pause();
    document.removeEventListener('visibilitychange', onVisibility);
    channel?.close();
    running.delete(stop);
    announce({ state: 'stopped' });
  }

  running.add(stop);
  document.addEventListener('visibilitychange', onVisibility);
  if (!document.hidden) run();
  return stop;
}

/** Stops every sender on the page and in every other tab (turning off, deleting the position). */
export function stopHereNow(): void {
  broadcastHereStop();
  for (const stop of [...running]) stop();
}
