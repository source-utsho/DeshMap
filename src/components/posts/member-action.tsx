'use client';

// The one way to everything that only a member may do (docs/specs/network-3-posts, C1): posting now,
// a like, a comment and a report later. A member's tap does it. A visitor's tap opens the Join sheet
// over the same screen, and when the page has come back drawn for a member, it goes on by itself.
//
// What was tapped rides in the address for Facebook's sake (src/lib/posts/intent.ts), but only in the
// history entry the Join sheet takes for itself (JoinSheet `address`). The page's own entry never has
// it, so however the sheet closes, it is gone. A page that opens with a `do` has it taken out at
// once, and only one that this very tab put there goes on.

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { JoinSheetLazy, MARK, preloadJoinSheet } from '@/components/join/JoinSheetLazy';
import { arrivalOf, carriesIntent, forgetIntent, keepIntent, keptIntent, pageOf, withIntent, type Intent } from '@/lib/posts/intent';

/* ───────────── what the buttons of one page share ───────────── */

/** One button (a heart, a line of a menu) for something only a member may do. */
export interface Part {
  intent: Intent;
  /** The server says so. Nothing here ever decides it. */
  member: boolean;
  run: () => void;
  /** Brings the button into view: a page that comes back from Facebook stands at its top. */
  show: () => void;
  /** Opens the Join sheet. `ours`: for a tap made in this tab, so the action goes on after it. */
  join: (back: string, ours: boolean) => void;
}

/** Signed in, the page has this long to come back drawn for a member. Later, nobody expects a sheet to open. */
export const GOES_ON_MS = 30_000;

interface Next {
  intent: Intent;
  /** Where it was tapped (`pageOf`). */
  page: string;
  until: number;
  /** The button that was tapped; null after a way back, when it is not known. */
  by: string | null;
  /** Not the action itself but the Join sheet for it. */
  join?: { back: string; ours: boolean };
}

/** In the page's order. */
const parts = new Map<string, Part>();
/** Whose Join sheet is open. */
let sheetOf: string | null = null;
let next: Next | null = null;

/** A button is on the page, for this reader. The answer takes it off again. */
export function enter(id: string, part: Part): () => void {
  parts.set(id, part);
  // After all effects of this commit: every button of the page is in by then, and Next's router,
  // whose effect is the last, hears of a changed address (`clean`).
  queueMicrotask(() => {
    arrive();
    goOn();
  });
  return () => {
    parts.delete(id);
  };
}

/** One Join sheet at a time, whichever button asked. False: another one is open. */
export function takeSheet(id: string): boolean {
  if (sheetOf !== null) return false;
  sheetOf = id;
  return true;
}

export function leaveSheet(id: string): void {
  if (sheetOf === id) sheetOf = null;
}

/** The Join sheet closed signed in: this goes on once the page is drawn for a member. */
export function goOnAfter(by: string, intent: Intent): void {
  next = { intent, by, page: pageOf(window.location), until: Date.now() + GOES_ON_MS };
}

/** Something tapped a moment ago is on its way, here on this page. */
function onItsWay(): boolean {
  if (next && (Date.now() > next.until || pageOf(window.location) !== next.page)) next = null;
  return next !== null;
}

/** The server no longer knows the member (401) this page was drawn for: once it is drawn for a visitor, the Join sheet opens, as at a visitor's tap. */
export function joinAfter(by: string, intent: Intent): void {
  const page = pageOf(window.location);
  keepIntent(intent, page);
  next = { intent, by, page, until: Date.now() + GOES_ON_MS, join: { back: '', ours: true } };
}

const partFor = (intent: Intent) => [...parts.values()].find((part) => part.intent === intent);

/** Does what is waiting, once, at one button, if there is one for it. */
function goOn(): void {
  if (!onItsWay() || !next) return;
  const part = (next.by !== null && parts.get(next.by)) || partFor(next.intent);
  // The Join sheet is for a page drawn for a visitor, the action for one drawn for a member.
  if (!part || part.member === (next.join !== undefined)) return;
  const { join } = next;
  next = null;
  part.show();
  if (join) part.join(join.back, join.ours);
  else part.run();
}

/** Reads a `do` out of the address and takes it away. An open Join sheet's own entry is not read. */
function arrive(): void {
  const [first] = parts.values();
  const { search, hash } = window.location;
  const page = pageOf(window.location);
  if (!first || sheetOf !== null) return;
  if (!carriesIntent(search)) {
    // Whoever tapped has gone on to another page, not to Facebook and back: the tap is spent.
    if (!next) forgetIntent();
    return;
  }

  const arrival = arrivalOf({ search, hash, kept: keptIntent(page), member: first.member });
  const until = Date.now() + GOES_ON_MS;
  if (arrival.act === 'join') {
    next = { intent: arrival.intent, by: null, page, until, join: { back: arrival.back, ours: true } };
    // Loaded again with the sheet open: this is still the sheet's entry, and the sheet takes it back.
    if (history.state?.[MARK] !== true) clean(!partFor(arrival.intent));
    return;
  }

  forgetIntent();
  clean(true);
  if (arrival.act === 'run') next = { intent: arrival.intent, by: null, page, until };
  if (arrival.act === 'ask') {
    void isJoining().then((yes) => {
      if (!yes) return;
      next = { intent: arrival.intent, by: null, page, until, join: { back: arrival.back, ours: false } };
      goOn();
    });
  }
}

/**
 * Takes `do` and the Join sheet's `#join=…` out of this entry's address.
 *
 * `tell`: Next's router takes the new address for its own; it does so for a state without its mark
 * `__NA`, and else writes the old one back at its next refresh. It is not told when the Join sheet
 * opens now: the sheet's entry does stand at the address with `do`, a late write of the router's
 * lands on that entry, and the sheet's closing puts the router right.
 */
function clean(tell: boolean): void {
  const { pathname, search, hash } = window.location;
  const address = pathname + withIntent(search, null) + (hash.startsWith('#join=') ? '' : hash);
  window.history.replaceState(tell ? { ...window.history.state, [MARK]: undefined, __NA: undefined } : window.history.state, '', address);
}

/** Whether this browser has a new account waiting for its name (step 2's proof, which no address can make). */
async function isJoining(): Promise<boolean> {
  try {
    const answer = await fetch('/api/auth/ways', { headers: { accept: 'application/json' } });
    return answer.ok && ((await answer.json()) as { joining?: unknown } | null)?.joining === true;
  } catch {
    return false;
  }
}

/**
 * The focus back to the button when its sheet closes, and for a moment longer: the sheet's history
 * entry goes a little later, and where the page's address has a fragment (`#records`), Chrome then
 * takes the focus from whatever has it.
 */
export function focusBack(opener: HTMLElement | null): void {
  opener?.focus();
  const until = performance.now() + 1_000;
  const look = () => {
    if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
    if (performance.now() < until) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

function show(button: HTMLElement | null): void {
  if (!button) return;
  const { top, bottom } = button.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) button.scrollIntoView({ block: 'center', behavior: 'instant' });
}

/* ───────────── one button ───────────── */

export interface MemberAction {
  /** The server says the reader is a member. */
  member: boolean;
  intent: Intent;
  /** Why a visitor is asked to join: the line over the Join sheet's first step. */
  lead: string;
  /** Does it, for a member: once for a tap. After joining it is called by itself, so it must never take back what is there. */
  run: () => void;
  /** Fetches the code of what `run` opens, while the finger is still down. */
  preload?: () => void;
}

/**
 * On the button: `ref={opener}`, `onPointerDown={reach}`, `onClick={tap}`, `aria-busy={busy}`; and
 * `joinSheet` beside it, not inside. `busy`: joined, or signed out, and the page is on its way.
 * `signIn`: for a member whom the server no longer knows; whatever sheet said so has closed.
 */
export function useMemberAction<E extends HTMLElement = HTMLButtonElement>({ member, intent, lead, run, preload }: MemberAction) {
  const id = useId();
  const router = useRouter();
  const opener = useRef<E>(null);
  const [sheet, setSheet] = useState<{ back: string; address?: string } | null>(null);
  /** The page is on its way back, drawn for a member or for a visitor. */
  const [comes, setComes] = useState<'member' | 'visitor' | null>(null);
  const act = useRef(run);

  const join = useCallback(
    (back: string, ours: boolean) => {
      if (!takeSheet(id)) return false;
      const { pathname, search } = window.location;
      setSheet({ back, address: ours ? pathname + withIntent(search, intent) : undefined });
      return true;
    },
    [id, intent],
  );

  useEffect(() => {
    act.current = run;
  });
  useEffect(() => enter(id, { intent, member, run: () => act.current(), show: () => show(opener.current), join }), [id, intent, member, join]);
  useEffect(() => () => leaveSheet(id), [id]);
  useEffect(() => {
    if (!comes) return;
    const timer = setTimeout(() => setComes(null), GOES_ON_MS);
    return () => clearTimeout(timer);
  }, [comes]);
  if (comes === (member ? 'member' : 'visitor')) setComes(null); // It is here.
  const busy = comes !== null;

  const tap = () => {
    if (busy) return;
    if (member) run();
    // One thing at a time: not while another button of the page, or this one, goes on after joining.
    else if (!onItsWay() && join('', true)) keepIntent(intent, pageOf(window.location));
  };

  const signIn = () => {
    joinAfter(id, intent);
    setComes('visitor');
    preloadJoinSheet();
    router.refresh();
  };

  const closed = (signedIn = false) => {
    leaveSheet(id);
    setSheet(null);
    forgetIntent();
    focusBack(opener.current);
    if (!signedIn || !sheet?.address) return;
    goOnAfter(id, intent);
    setComes('member');
  };

  return {
    opener,
    busy,
    reach: member ? preload : preloadJoinSheet,
    tap,
    signIn,
    joinSheet: sheet && <JoinSheetLazy open lead={lead} back={sheet.back} address={sheet.address} onClose={closed} />,
  };
}
