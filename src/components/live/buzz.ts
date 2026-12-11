// The boundary notice's one light vibration (docs/DESIGN.md "Live map"): on unless the visitor turned
// it off in the layers panel (./LiveSettings.tsx), never under reduced motion, only where the phone
// can. Kept on this device only.

const KEY = 'deshmap.live.buzz';

export function buzzWanted(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setBuzzWanted(on: boolean): void {
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, '0');
  } catch {
    // Storage refused: the choice lasts for this page only.
  }
}

export function canBuzz(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/** 20 ms, where allowed. */
export function buzz(): void {
  if (!canBuzz() || !buzzWanted()) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    navigator.vibrate(20);
  } catch {
    // A browser that refuses (no user gesture yet): nothing to do.
  }
}
