'use client';

import { useEffect, useRef } from 'react';

// The sheet's last view, across mounts: the country's header and a place's are different trees.
let shownBefore: string | undefined;

/**
 * Hands the keyboard to the sheet's new heading when the control that changed the view went with
 * it (review round 6: "শুধু সেখানকার কাজ" on the near-me card and the place's close button left
 * focus on <body>, and nothing told a screen reader the place had changed). Only after a change of
 * view, and only when focus is lost: a tap on the map keeps it where it is. Its own chunk
 * (HomeSheetLazy): the map route has no room for it.
 */
export function SheetFocus({ view }: { view: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const changed = shownBefore !== undefined && shownBefore !== view;
    shownBefore = view;
    if (changed && document.activeElement === document.body) mark.current?.parentElement?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [view]);
  return <span ref={mark} hidden />;
}
