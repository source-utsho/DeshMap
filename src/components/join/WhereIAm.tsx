'use client';

// "Where I am now" (network step 2, SPEC B30, B32; card C8 part b): a button beside the area
// search. What will be sent and kept is said under it before any tap (SPEC §5). Only a press reads
// the phone's position (the browser may ask for leave then, never on load); the point goes in the
// body of one POST /api/auth/position (use 'area') and nowhere else: no address, no storage, no log
// line. The server sets the area to the upazila the point is in and follows it, and names the union,
// which `PlacedArea` offers one tap away. Refused, the search above keeps working and one plain line
// says so. Words: the contrib namespace (the sheet adds it with PositionWords).

import { LocateFixed, MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { followItem } from '@/lib/follow/client';
import { placeName } from '@/lib/i18n';
import { PLACE_BUTTON, type AreaChoice } from './area-client';
import { post, type Line } from './join-client';
import { geolocationLine, positionProblemLine, readPositionOnce } from './position-client';
import { sayPosition, useOtherPositionSaid } from './position-said';
import { useSay } from './parts';

/** What "Where I am now" came to: the area set (and followed, unless the list was full), and its union. */
export interface Placed {
  area: AreaChoice;
  followed: boolean;
  union: AreaChoice | null;
}

const choiceOf = (p: AreaChoice): AreaChoice => ({ placeId: p.placeId, tier: p.tier, nameBn: p.nameBn, nameEn: p.nameEn });

export function WhereIAm({
  disabled = false,
  onPlaced,
  onAccountPage = false,
}: {
  disabled?: boolean;
  onPlaced: (placed: Placed) => void;
  /** On /me the place to delete it is a section below, not “My page” (C17 m13). */
  onAccountPage?: boolean;
}) {
  const { t } = useI18n();
  const say = useSay();
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const live = useRef(true);
  // Another control stored or deleted the position: a line about this button's last press is stale (C18 item 1).
  useOtherPositionSaid('where', () => {
    if (!busy) setLine(null);
  });
  useEffect(() => {
    // Set again on every mount: React's development double mount runs the cleanup once in between.
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const locate = async () => {
    setBusy(true);
    setLine({ key: 'contrib.position.locating' });
    const read = await readPositionOnce();
    if (!live.current) return;
    if ('error' in read) {
      setBusy(false);
      return setLine(geolocationLine(read.error, false));
    }
    const { latitude: lat, longitude: lng, accuracy } = read.position.coords;
    const answer = await post<{ area: AreaChoice; followed: boolean; union: AreaChoice | null }>('/api/auth/position', {
      lat,
      lng,
      accuracy,
      at: read.position.timestamp,
      use: 'area',
    });
    if (!live.current) return;
    setBusy(false);
    if (!answer.ok) return setLine(positionProblemLine(answer.problem.type));
    setLine(null);
    sayPosition('stored', 'where');
    const { area, followed, union } = answer.data;
    // The server follows the area with the account; the device's list shows it at once too.
    if (followed) followItem('place', area.placeId);
    onPlaced({ area: choiceOf(area), followed, union: union && union.placeId !== area.placeId ? choiceOf(union) : null });
  };

  const said = line ? say(line) : '';
  const problem = line !== null && line.key !== 'contrib.position.locating';
  return (
    <div className="flex flex-col gap-2" data-testid="where-i-am-box">
      <Button
        type="button"
        variant="outline"
        className="w-full"
        busy={busy}
        disabled={disabled}
        icon={<LocateFixed aria-hidden className="size-5" />}
        onClick={() => void locate()}
        data-testid="where-i-am"
        aria-describedby="where-i-am-lead where-i-am-kept"
      >
        {t('contrib.position.whereNow')}
      </Button>
      <p id="where-i-am-lead" className="text-small text-muted" data-testid="where-i-am-lead">
        {t('contrib.position.whereNow.lead')}
      </p>
      {/* What this press alone keeps, and where to delete it (SPEC §5; C15 item 38). */}
      <p id="where-i-am-kept" className="text-small text-muted" data-testid="where-i-am-kept">
        {t(onAccountPage ? 'contrib.position.whereNow.kept.me' : 'contrib.position.whereNow.kept')}
      </p>
      {/* One element per role, both always there, so a reader hears each change (C15 item 41). */}
      <p role="status" className="text-small text-muted empty:hidden" data-testid="where-i-am-status">
        {problem ? '' : said}
      </p>
      <p role="alert" className="text-small text-st-overdue empty:hidden" data-testid="where-i-am-problem">
        {problem ? said : ''}
      </p>
    </div>
  );
}

/**
 * After "Where I am now": the area it set, said once, the union one tap away (the ordinary
 * POST /api/auth/area through `onUnion`), and the way on.
 */
export function PlacedArea({
  placed,
  busy,
  done,
  onUnion,
  onDone,
}: {
  placed: Placed;
  busy: boolean;
  /** The way on: on in the sheet, done on the account page. */
  done: 'continue' | 'done';
  onUnion: (union: AreaChoice) => void;
  onDone: () => void;
}) {
  const { t, lang } = useI18n();
  const name = placeName(placed.area, lang);
  // The press stored a position; the switch or "Delete it" may delete it while this is still shown,
  // and store one again: the line says only what is true now (C18 item 1).
  const [stored, setStored] = useState(true);
  useOtherPositionSaid('where', (said) => setStored(said.state === 'stored'));
  return (
    <div className="flex flex-col gap-4" data-testid="where-i-am-placed" data-place-id={placed.area.placeId}>
      <p role="status" className="flex items-start gap-3 rounded-card border border-accent bg-accent-soft px-4 py-3 text-body text-fg">
        <MapPin aria-hidden className="mt-0.5 size-5 flex-none text-accent" />
        <span className="min-w-0 break-words">{t(placed.followed ? 'contrib.position.area' : 'contrib.position.area.full', { place: name })}</span>
      </p>
      {/* The press stored a position: said here, with where to delete it, now that the lines under the button are gone (C17 item 9). */}
      {stored && (
        <p className="-mt-2 text-small text-muted" data-testid="where-i-am-stored">
          {t(done === 'continue' ? 'contrib.position.stored' : 'contrib.position.stored.me')}
        </p>
      )}
      {placed.union && (
        <button
          type="button"
          data-testid="where-i-am-union"
          data-place-id={placed.union.placeId}
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={() => onUnion(placed.union!)}
          className={cn(PLACE_BUTTON, 'border-line bg-surface hover:bg-surface-2')}
        >
          <MapPin aria-hidden className="size-5 flex-none text-muted" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-body font-medium break-words">{t('contrib.position.union', { place: placeName(placed.union, lang) })}</span>
            <span className="text-small text-muted">{t('contrib.position.union.hint')}</span>
          </span>
        </button>
      )}
      {/* Choosing the union does not unfollow the upazila (setArea never unfollows): said here (C15 item 40). */}
      {placed.union && placed.followed && (
        <p className="-mt-2 text-small text-muted" data-testid="where-i-am-union-stays">
          {t('contrib.position.union.stays', { place: name })}
        </p>
      )}
      <Button className="w-full" disabled={busy} onClick={onDone} data-testid="where-i-am-done">
        {t(done === 'continue' ? 'contrib.position.continue' : 'contrib.position.done')}
      </Button>
    </div>
  );
}
