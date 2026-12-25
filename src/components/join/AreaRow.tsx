'use client';

// The account page's area row (network step 2, B15, B16; card C11 part c): the area, or that there
// is none, and a button to choose or change it. The chooser is the sheet's own (AreaChooser, with
// "Where I am now" beside the search), loaded only when the button is pressed (fetched as soon as
// a finger is down on it). Under it, "Keep my area where I am", its state from the page (`hereOf`).
// What the join sheet's area step says ("later on your account page too") is made true here.

import { MapPin } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { partOr } from '@/components/ui/lazy-part';
import { followItem } from '@/lib/follow/client';
import { placeName } from '@/lib/i18n';
import { areaProblemLine, type AreaChoice } from './area-client';
import { HereToggle, type HereState } from './HereToggle';
import { post, type Line } from './join-client';
import { ErrorLine, useSay } from './parts';
import type { Placed } from './WhereIAm';

const loadChooser = () => import('./AreaChooser').then((m) => m.AreaChooser);
const loadWhere = () => import('./WhereIAm');
const AreaChooser = dynamic(partOr(loadChooser), { ssr: false, loading: () => <div aria-hidden className="h-40 rounded-card bg-surface-2" /> });
const WhereIAm = dynamic(partOr(() => loadWhere().then((m) => m.WhereIAm)), { ssr: false, loading: () => <div aria-hidden className="h-12 rounded-full bg-surface-2" /> });
const PlacedArea = dynamic(partOr(() => loadWhere().then((m) => m.PlacedArea)), { ssr: false });

export function AreaRow({ area, here }: { area: AreaChoice | null; here: HereState }) {
  const { t, lang } = useI18n();
  const say = useSay();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Line | null>(null);
  const [said, setSaid] = useState<Line | null>(null);

  const close = (line: Line | null) => {
    setOpen(false);
    setPlaced(null);
    setSaid(line);
    router.refresh();
  };

  const choose = async (place: AreaChoice) => {
    setBusy(true);
    setError(null);
    const answer = await post<{ ok: true; followed: boolean }>('/api/auth/area', { placeId: place.placeId });
    setBusy(false);
    if (!answer.ok) return setError(areaProblemLine(answer.problem, lang));
    // The server follows the area with the account (B7); the device's list shows it at once too.
    if (answer.data.followed) followItem('place', place.placeId);
    close({ key: answer.data.followed ? 'contrib.position.area' : 'contrib.position.area.full', values: { place: placeName(place, lang) } });
  };

  const preload = () => {
    void loadChooser();
    void loadWhere();
  };

  return (
    <div className="flex flex-col gap-4" data-testid="area-row">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex min-w-0 flex-1 items-center gap-2 text-body text-fg" data-testid="area-row-place" data-place-id={area?.placeId ?? ''}>
            {area && <MapPin aria-hidden className="size-5 flex-none text-accent" />}
            <span className={area ? 'font-semibold break-words' : 'text-muted'}>{area ? placeName(area, lang) : t('contrib.me.area.none')}</span>
          </p>
          {!open && (
            <Button
              variant={area ? 'outline' : 'soft'}
              onPointerDown={preload}
              onFocus={preload}
              onClick={() => {
                setSaid(null);
                setError(null);
                setOpen(true);
              }}
              data-testid="area-row-change"
            >
              {t(area ? 'contrib.me.area.change' : 'contrib.me.area.choose')}
            </Button>
          )}
        </div>
        <p className="text-small text-muted">{t('join.area.helper')}</p>
        <p className="text-small text-muted">{t('join.area.follows')}</p>
      </div>

      {said && (
        <p role="status" className="text-small font-medium text-fg" data-testid="area-row-said">
          {say(said)}
        </p>
      )}

      {open && (
        <div className="flex flex-col gap-3 rounded-card border border-line p-3" data-testid="join-area">
          {placed ? (
            <PlacedArea
              placed={placed}
              busy={busy}
              done="done"
              onUnion={(union) => void choose(union)}
              onDone={() => close({ key: placed.followed ? 'contrib.position.area' : 'contrib.position.area.full', values: { place: placeName(placed.area, lang) } })}
            />
          ) : (
            <AreaChooser busy={busy} onChoose={(place) => void choose(place)} whereIAm={<WhereIAm disabled={busy} onPlaced={setPlaced} onAccountPage />} />
          )}
          <ErrorLine text={error ? say(error) : null} />
          {!placed && (
            <Button variant="ghost" className="w-full" disabled={busy} onClick={() => setOpen(false)} data-testid="area-row-cancel">
              {t('contrib.me.area.cancel')}
            </Button>
          )}
        </div>
      )}

      <HereToggle initial={here} />
    </div>
  );
}
