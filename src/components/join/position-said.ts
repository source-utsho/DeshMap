// Every position line on screen tells the present state (card C18 item 1, second walk N2). Three
// controls change the one stored position: "Where I am now" stores it, "Keep my area where I am"
// stores it when turned on and deletes it when turned off, "Delete it" on /me deletes it. Each says
// what it did on one window event, and the others' lines follow at once: an earlier "deleted" goes
// when a position is stored, "stored" goes when it is deleted, the account page's row changes before
// any other press. The event carries only which control and what happened: never a position.

import { useEffect, useRef } from 'react';

export const POSITION_EVENT = 'dm-position';

/** Which control said it. */
export type PositionFrom = 'where' | 'here' | 'row';

export interface PositionSaid {
  state: 'stored' | 'deleted';
  from: PositionFrom;
  /** When it happened (ms), for the account page's "last sent". */
  at: number;
}

/** Tells the other position lines on the page what just happened to the stored position. */
export function sayPosition(state: PositionSaid['state'], from: PositionFrom): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<PositionSaid>(POSITION_EVENT, { detail: { state, from, at: Date.now() } }));
}

/** Hears what the other controls did (never its own). */
export function useOtherPositionSaid(from: PositionFrom, hear: (said: PositionSaid) => void): void {
  const latest = useRef(hear);
  useEffect(() => {
    latest.current = hear;
  });
  useEffect(() => {
    const on = (event: Event) => {
      const said = (event as CustomEvent<PositionSaid>).detail;
      if (said && said.from !== from) latest.current(said);
    };
    window.addEventListener(POSITION_EVENT, on);
    return () => window.removeEventListener(POSITION_EVENT, on);
  }, [from]);
}
