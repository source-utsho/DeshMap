// The way back to the map, kept for this visit only (sessionStorage): the map address last shown,
// and per address where the sheet stood and how far its feed was scrolled. Review round 1 (9 Dec
// 2026): "back to the map" on every page went to the country view, and the browser's Back from a
// work page put the sheet at half with the feed at its top, so a visitor reading a place's feed
// card by card had to find their place again each time. Never a position on the earth: only
// addresses of DeshMap's own map and a sheet's scroll offset.

import { isPlaceId } from '../ids';
import { readLastPlace } from './last-place';

export type SheetStopName = 'peek' | 'half' | 'full';

export interface SheetPosition {
  stop: SheetStopName;
  /** The sheet body's scrollTop, in CSS pixels. */
  scrollTop: number;
}

type KeyValue = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

const MAP_URL_KEY = 'deshmap.mapUrl';
const POSITIONS_KEY = 'deshmap.sheetPositions';
const RETURN_KEY = 'deshmap.mapReturn';
/** Addresses kept: enough for a visit's places, small enough to never matter. */
const MAX_POSITIONS = 20;
/** A "back to the map" press counts for this long (the map page has to load first). */
const RETURN_WINDOW_MS = 15_000;
const STOPS: readonly SheetStopName[] = ['peek', 'half', 'full'];

function session(): KeyValue | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Only DeshMap's own map: "/" with a query, nothing that could lead elsewhere. */
export function isMapUrl(url: unknown): url is string {
  return typeof url === 'string' && url.length <= 2000 && (url === '/' || url.startsWith('/?')) && !url.includes('//');
}

export function rememberMapUrl(url: string, storage: KeyValue | null = session()): void {
  if (!isMapUrl(url)) return;
  try {
    storage?.setItem(MAP_URL_KEY, url);
  } catch {
    // Storage refused: "back to the map" falls back to the page's own place or the last one.
  }
}

/**
 * Where "back to the map" goes: the page's own place when it has one (a place page), else the map
 * as the visitor left it in this visit, else the last place they looked at, else the country.
 */
export function mapReturnHref(
  ownPlaceId: string | null,
  storage: KeyValue | null = session(),
  lastPlaceId: string | null = typeof window === 'undefined' ? null : (readLastPlace()?.placeId ?? null),
): string {
  if (ownPlaceId && isPlaceId(ownPlaceId) && ownPlaceId !== 'BD') return `/?place=${encodeURIComponent(ownPlaceId)}`;
  try {
    const stored = storage?.getItem(MAP_URL_KEY);
    if (isMapUrl(stored)) return stored;
  } catch {
    // fall through
  }
  if (lastPlaceId && isPlaceId(lastPlaceId) && lastPlaceId !== 'BD') return `/?place=${encodeURIComponent(lastPlaceId)}`;
  return '/';
}

function readAll(storage: KeyValue | null): [string, SheetPosition][] {
  try {
    const raw = storage?.getItem(POSITIONS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.filter(
      (e): e is [string, SheetPosition] =>
        Array.isArray(e) && isMapUrl(e[0]) && typeof e[1] === 'object' && e[1] !== null && STOPS.includes(e[1].stop) && Number.isFinite(e[1].scrollTop) && e[1].scrollTop >= 0,
    );
  } catch {
    return [];
  }
}

export function saveSheetPosition(url: string, position: SheetPosition, storage: KeyValue | null = session()): void {
  if (!isMapUrl(url) || !STOPS.includes(position.stop)) return;
  const entry: [string, SheetPosition] = [url, { stop: position.stop, scrollTop: Math.max(0, Math.round(position.scrollTop)) }];
  const list = [entry, ...readAll(storage).filter(([u]) => u !== url)].slice(0, MAX_POSITIONS);
  try {
    storage?.setItem(POSITIONS_KEY, JSON.stringify(list));
  } catch {
    // Nothing to do: the sheet simply opens as new.
  }
}

export function readSheetPosition(url: string, storage: KeyValue | null = session()): SheetPosition | null {
  return readAll(storage).find(([u]) => u === url)?.[1] ?? null;
}

/** Called by "back to the map": the map page that opens next puts the sheet back as it was. */
export function markMapReturn(now = Date.now(), storage: KeyValue | null = session()): void {
  try {
    storage?.setItem(RETURN_KEY, String(now));
  } catch {
    // The map then opens at half, as for any visit.
  }
}

/** Whether the map is being returned to (and forgets it: once). */
export function takeMapReturn(now = Date.now(), storage: KeyValue | null = session()): boolean {
  try {
    const at = Number(storage?.getItem(RETURN_KEY));
    if (storage?.removeItem) storage.removeItem(RETURN_KEY);
    else storage?.setItem(RETURN_KEY, '');
    return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at < RETURN_WINDOW_MS;
  } catch {
    return false;
  }
}

/* The browser's Back and Forward: the map module stays loaded while other pages show, so it hears them. */
let poppedAt = -Infinity;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    poppedAt = Date.now();
  });
}

/** Whether this page was reached by the browser's Back or Forward (just now, or as the page load); once. */
export function takeHistoryReturn(now = Date.now()): boolean {
  if (now - poppedAt < RETURN_WINDOW_MS) {
    poppedAt = -Infinity;
    return true;
  }
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return nav?.type === 'back_forward' && performance.now() < RETURN_WINDOW_MS;
  } catch {
    return false;
  }
}

/**
 * On arrival by the browser's Back or by "back to the map": the saved stop, then the saved scroll,
 * held each frame until it has stayed put a moment (the full stop's scrolling and a list's kept
 * pages arrive over the next frames; up to five seconds), unless the visitor moves first. Returns
 * whether a position is being put back; `done` is called when it is over.
 */
export function putSheetBack(o: { url: string; body: () => HTMLElement | null; setStop: (stop: SheetStopName) => void; done: () => void }): boolean {
  const returning = takeHistoryReturn() || takeMapReturn();
  const saved = returning ? readSheetPosition(o.url) : null;
  if (!saved) return false;
  o.setStop(saved.stop);
  let frames = 0;
  let steady = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
  };
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  for (const type of inputs) window.addEventListener(type, stop, { once: true, passive: true });
  const settle = () => {
    const body = o.body();
    if (!stopped && body) {
      if (Math.abs(body.scrollTop - saved.scrollTop) > 2) {
        body.scrollTop = saved.scrollTop;
        steady = 0;
      } else steady++;
    }
    if (!stopped && steady < 30 && ++frames < 300) {
      requestAnimationFrame(settle);
      return;
    }
    for (const type of inputs) window.removeEventListener(type, stop);
    o.done();
  };
  requestAnimationFrame(settle);
  return true;
}
