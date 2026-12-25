'use client';

// "Keep my area where I am" (network step 2, SPEC B31, B34, B35; card C9 part b): a switch under
// the area choice in the sheet and on the account page. What will be sent and kept is said under it
// before any tap (SPEC §5). Turning it on reads one fix during the press (the only moment the
// browser may ask for leave), turns it on on the server and sends that fix; the sender in
// here-now.ts (started by Panes once the page knows it is on) sends the rest. Off deletes the stored
// position on the server in the same request.
//
// Its on/off comes from the server only: the page's `hereOf` and turnHere's answer. The "here now"
// event (`dm-here-now`) can only change which place is shown, never on or off: it says `stopped`
// whenever a sender goes away (every unmount of the map), which is not the member turning it off.
// here-now.ts is loaded on the first press, or at once when it is already on (to hear new places).

import { ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { placeName } from '@/lib/i18n';
import type { LastPlace } from '@/lib/map/last-place';
import type { AreaChoice } from './area-client';
import type { HERE_EVENT, HereEvent } from './here-now';
import type { Line } from './join-client';
import { useSay } from './parts';
import { geolocationLine, positionProblemLine, readPositionOnce } from './position-client';
import { sayPosition, useOtherPositionSaid } from './position-said';

// here-now.ts's HERE_EVENT, written out so the switch does not load the sender to listen; the type
// keeps the two equal.
const EVENT: typeof HERE_EVENT = 'dm-here-now';

const load = () => import('./here-now');

export interface HereState {
  on: boolean;
  /** The place "here now", when a position has set one. */
  place: AreaChoice | LastPlace | null;
}

type Shown = { place: AreaChoice | LastPlace; followed: boolean | null } | null;

/** What the switch shows now: on, and the place it is in when known (with whether it is followed, when known). */
export type HereShown = { on: boolean; place: AreaChoice | LastPlace | null; followed: boolean | null };

export function HereToggle({
  initial,
  refresh = true,
  onShown,
}: {
  initial: HereState;
  /** The sheet reads the page again only when it closes: a refresh now would drop it. */
  refresh?: boolean;
  /** Told whenever on/off or the place changes: the area step goes on with it (C18 item 2). */
  onShown?: (shown: HereShown) => void;
}) {
  const { t, lang } = useI18n();
  const say = useSay();
  const router = useRouter();
  const [on, setOn] = useState(initial.on);
  const [shown, setShown] = useState<Shown>(initial.place ? { place: initial.place, followed: null } : null);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  // The page's word changed (the stored position deleted on /me turns this off): it wins.
  const [given, setGiven] = useState(initial.on);
  if (given !== initial.on) {
    setGiven(initial.on);
    setOn(initial.on);
    if (!initial.on) setShown(null);
  }

  // Another control stored or deleted the position: what this switch last said about it is stale
  // ("deleted" beside a new "stored"), so it goes. "Delete it" also turned the switch off on the
  // server: it shows off at once, before the page's refresh (C18 item 1).
  useOtherPositionSaid('here', (said) => {
    if (busy) return;
    setLines([]);
    if (said.state === 'deleted' && said.from === 'row') {
      setOn(false);
      setShown(null);
    }
  });

  const tell = useRef(onShown);
  useEffect(() => {
    tell.current = onShown;
  });
  useEffect(() => {
    tell.current?.({ on, place: on ? (shown?.place ?? null) : null, followed: on ? (shown?.followed ?? null) : null });
  }, [on, shown]);

  useEffect(() => {
    if (!on) return;
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<HereEvent>).detail;
      if (detail?.state === 'place') setShown({ place: detail.place, followed: null });
    };
    window.addEventListener(EVENT, onEvent);
    return () => window.removeEventListener(EVENT, onEvent);
  }, [on]);

  const turnOn = async () => {
    setLines([{ key: 'contrib.position.locating' }]);
    const read = await readPositionOnce();
    if ('error' in read) return setLines([geolocationLine(read.error, true)]);
    const here = await load();
    const turned = await here.turnHere(true);
    if (turned.kind !== 'on') return setLines([turnLine(turned.kind)]);
    setOn(true);
    const sent = await here.sendHere(read.position);
    if (sent.kind === 'place') {
      setShown({ place: sent.place, followed: sent.followed });
      setLines([]);
      sayPosition('stored', 'here');
    } else if (sent.kind === 'refused') {
      setLines([{ key: 'contrib.position.here.none' }, positionProblemLine(sent.reason)]);
    } else if (sent.kind === 'off') {
      // Turned off again elsewhere between the two requests: the server's word stands.
      setOn(false);
      setLines([{ key: 'contrib.position.failed' }]);
    } else {
      setLines([{ key: 'contrib.position.here.none' }, turnLine(sent.kind)]);
    }
    // The page learns it is on (Panes starts the sender; /me shows the stored position).
    if (refresh) router.refresh();
  };

  const turnOff = async () => {
    const here = await load();
    const turned = await here.turnHere(false);
    if (turned.kind !== 'off') return setLines([turnLine(turned.kind)]);
    setOn(false);
    setShown(null);
    setLines([{ key: turned.deleted ? 'contrib.position.here.off.deleted' : 'contrib.position.here.off' }]);
    if (turned.deleted) sayPosition('deleted', 'here');
    if (refresh) router.refresh();
  };

  const press = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await (on ? turnOff() : turnOn());
    } finally {
      setBusy(false);
    }
  };

  const status = on
    ? shown
      ? t(shown.followed === false ? 'contrib.position.here.place.full' : shown.followed ? 'contrib.position.here.place' : 'contrib.position.here.now', {
          place: placeName(shown.place, lang),
        })
      : lines.length === 0
        ? t('contrib.position.here.waiting')
        : ''
    : '';

  return (
    <div className="flex flex-col gap-2" data-testid="here-toggle" data-on={on ? 'true' : 'false'}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-busy={busy || undefined}
        aria-describedby="here-toggle-lead"
        disabled={busy}
        onClick={() => void press()}
        data-testid="here-switch"
        className="pressable tap flex min-h-12 w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-2.5 text-left text-body font-semibold text-fg hover:bg-surface-2 disabled:opacity-60"
      >
        <span className="min-w-0 flex-1 break-words">{t('contrib.position.keepHere')}</span>
        <span
          aria-hidden
          className={cn('relative inline-flex h-7 w-12 flex-none rounded-full transition-colors', on ? 'bg-accent' : 'bg-line')}
        >
          <span className={cn('absolute top-0.5 size-6 rounded-full bg-surface shadow transition-transform', on ? 'translate-x-5.5' : 'translate-x-0.5')} />
        </span>
      </button>
      {/* What the switch came to, directly under it (C17 item 8). Each role its own element, always
          there (C15 item 41): the place and the plain lines are statuses, what went wrong is the alert. */}
      <p role="status" className="text-small font-medium text-fg empty:hidden" data-testid="here-toggle-place">
        {status}
      </p>
      <div role="status" data-testid="here-toggle-line" className="flex flex-col gap-1 empty:hidden">
        {lines.filter((l) => !isProblem(l)).map((l) => (
          <p key={l.key} className="text-small text-muted">
            {say(l)}
          </p>
        ))}
      </div>
      <div role="alert" data-testid="here-toggle-problem" className="flex flex-col gap-1 empty:hidden">
        {lines.filter(isProblem).map((l) => (
          <p key={l.key} className="text-small text-st-overdue">
            {say(l)}
          </p>
        ))}
      </div>
      {/* SPEC §5's line, before any tap: what is sent, what is kept, how it is deleted. */}
      <p id="here-toggle-lead" className="text-small text-muted" data-testid="here-toggle-lead">
        {t('contrib.position.keepHere.lead')}
      </p>
      {/* Following, battery and some phones: folded, so the step reads calmly; a real disclosure (C17 item 8). */}
      <details className="group" data-testid="here-toggle-more">
        <summary className="pressable tap inline-flex cursor-pointer list-none items-center gap-1 rounded-full text-small font-medium text-accent [&::-webkit-details-marker]:hidden">
          {t('contrib.position.more')}
          <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-1.5 pb-1 text-small text-muted" data-testid="here-toggle-help">
          <p>{t('contrib.position.keepHere.follows')}</p>
          <p>{t('contrib.position.keepHere.battery')}</p>
        </div>
      </details>
    </div>
  );
}

/** A line that says something went wrong (not "locating", not the switch's own state). */
function isProblem(l: Line): boolean {
  return l.key !== 'contrib.position.locating' && !l.key.startsWith('contrib.position.here.');
}

function turnLine(kind: 'off' | 'signed_out' | 'blocked' | 'refused' | 'network' | 'on'): Line {
  if (kind === 'signed_out') return { key: 'contrib.position.signedOut' };
  if (kind === 'blocked') return { key: 'contrib.position.blocked' };
  if (kind === 'network') return { key: 'contrib.position.offline' };
  return { key: 'contrib.position.failed' };
}
