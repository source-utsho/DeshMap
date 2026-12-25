'use client';

// The area step (B6, B15; cards C7, C8 b, C9 b): only a new account sees it, right after the name.
// AreaChooser draws the choice (the map's place as one tap, the search, "Where I am now" beside
// it); the sheet sends a chosen place to POST /api/auth/area, which also follows it. After "Where I
// am now" the area is already set: the step says which, offers the union, and goes on. Under the
// choice, "Keep my area where I am". Turned on, with the place it is in known, the step says that
// place at the top in the switch's words and goes on with "Continue" (C18 item 2): it is where the
// member is now, not a chosen area (the server sets none, PLAN §2 m). It can be skipped: a member
// with no area keeps today's opening of the map. Only the two position controls read the phone's
// position, only when pressed.

import { MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { placeName } from '@/lib/i18n';
import { AreaChooser } from './AreaChooser';
import { hereKey, type AreaChoice } from './area-client';
import { HereToggle, type HereShown } from './HereToggle';
import type { ChosenArea } from './PasskeyOffer';
import { ErrorLine } from './parts';
import { PositionWords } from './PositionWords';
import { PlacedArea, WhereIAm, type Placed } from './WhereIAm';

const OFF = { on: false, place: null } as const;

export function AreaStep({
  busy,
  error,
  onChoose,
  onPlaced,
  onSkip,
}: {
  busy: boolean;
  error: string | null;
  onChoose: (place: AreaChoice) => void;
  /** "Where I am now" set the area (the server did): the sheet goes on as after a choice. */
  onPlaced: (area: ChosenArea) => void;
  onSkip: () => void;
}) {
  const { t, lang } = useI18n();
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [shown, setShown] = useState<HereShown | null>(null);
  // "Keep my area where I am" on and its place known, nothing placed by "Where I am now".
  const here = !placed && shown?.on && shown.place ? { place: shown.place, followed: shown.followed } : null;
  const hereArea = () =>
    here && onPlaced({ place: { placeId: here.place.placeId, tier: here.place.tier, nameBn: here.place.nameBn, nameEn: here.place.nameEn }, followed: here.followed, here: true });
  // The line sits under the results: on a phone, after a tap on one of eight, it was below the
  // screen. It is brought into sight when it appears (C15 item 24).
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) root.current?.querySelector('[data-testid="join-error"]')?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  return (
    <div ref={root} className="flex flex-col gap-4" data-testid="join-area">
      <div className="flex flex-col gap-1">
        <p className="text-body text-muted">{t('join.area.helper')}</p>
        <p className="text-small text-muted" data-testid="join-area-follows">
          {t('join.area.follows')}
        </p>
      </div>

      {here && (
        <p className="flex items-start gap-3 rounded-card border border-accent bg-accent-soft px-4 py-3 text-body text-fg" data-testid="join-area-here">
          <MapPin aria-hidden className="mt-0.5 size-5 flex-none text-accent" />
          <span className="min-w-0 break-words">
            {t(hereKey(here.followed), { place: placeName(here.place, lang) })}
          </span>
        </p>
      )}

      {placed ? (
        <PositionWords holder="h-24">
          <PlacedArea
            placed={placed}
            busy={busy}
            done="continue"
            onUnion={onChoose}
            onDone={() => onPlaced({ place: placed.area, followed: placed.followed })}
          />
        </PositionWords>
      ) : (
        <AreaChooser
          busy={busy}
          onChoose={onChoose}
          whereIAm={
            <PositionWords>
              <WhereIAm disabled={busy} onPlaced={setPlaced} />
            </PositionWords>
          }
        />
      )}

      <ErrorLine text={error} />

      <PositionWords>
        <HereToggle initial={OFF} refresh={false} onShown={setShown} />
      </PositionWords>

      {!placed && (
        <div className="flex flex-col gap-1.5">
          {here && (
            <Button className="mb-1 w-full" disabled={busy} onClick={hereArea} data-testid="join-area-continue">
              {t('join.area.continue')}
            </Button>
          )}
          <Button variant="ghost" className="w-full" disabled={busy} onClick={onSkip} data-testid="join-area-skip">
            {t('join.area.skip')}
          </Button>
          <p className="text-center text-small text-muted">{t('join.area.later')}</p>
        </div>
      )}
    </div>
  );
}
