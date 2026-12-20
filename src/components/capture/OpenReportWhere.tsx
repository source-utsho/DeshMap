'use client';

// The open report's own part of the capture flow (docs/DESIGN.md "Capture and Find it"), after
// "None of these": where it is — the LGED road the phone is on (a choice at a junction, and "not on
// these roads") and the union, pourashava or city corporation it is in, both worked out on the phone
// (./road-snap.ts, src/components/live/area.ts) — then "What will be sent", said plainly from
// openReportLeaves, and the switch "Also send my exact position", off by default and offered only on
// a fix of ± 1 km or better. The state lives in CaptureFlow, which sends.

import { LocateFixed, MapPin, Route } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { accuracyWords, type Fix } from '@/lib/contrib/confirm';
import { canAttachPosition, openReportLeaves } from '@/lib/contrib/open-report';
import type { PhotoShows } from '@/lib/contrib/photo-shows';
import { formatNumber } from '@/lib/format';
import type { NearPlace } from '@/lib/map/nearme';
import { keptRoad, NO_ROAD, type SnappedRoad } from './road-snap';

/** The phone's area as the flow knows it: looking, found (or none there), or the lookup failed. */
export type AreaState = { kind: 'idle' } | { kind: 'busy' } | { kind: 'found'; area: NearPlace | null } | { kind: 'failed' };

export interface OpenReportWhereProps {
  fix: Fix | null;
  locating: 'idle' | 'busy' | 'failed';
  onLocate: () => void;
  area: AreaState;
  roads: SnappedRoad[];
  /** The road kept: a code, NO_ROAD, or null for the flow's default (the one road, when there is only one). */
  road: string | null;
  onRoad: (code: string) => void;
  shows: PhotoShows | null;
  attach: boolean;
  onAttach: (on: boolean) => void;
  photoPlace: 'none' | 'removed' | 'kept';
}

export function OpenReportWhere({ fix, locating, onLocate, area, roads, road, onRoad, shows, attach, onAttach, photoPlace }: OpenReportWhereProps) {
  const { lang, t } = useI18n();
  const kept = keptRoad(roads, road);
  const offerPosition = canAttachPosition(fix);
  const found = area.kind === 'found' ? area.area : null;
  const placeName = found ? (lang === 'bn' ? found.nameBn : found.nameEn) : null;
  const leaves = openReportLeaves({ road: kept !== null, position: attach && offerPosition, photoPlace });
  const roadName = (r: SnappedRoad) => r.name ?? t('capture.road.noName');

  return (
    <section className="flex flex-col gap-4" aria-labelledby="open-where-h" data-testid="open-report">
      <div>
        <h2 id="open-where-h" className="text-body font-semibold text-fg">
          {t('capture.open.where')}
        </h2>
        <p className="mt-0.5 text-caption text-muted">{t('capture.open.whereNote')}</p>
      </div>

      {!fix && (
        <div>
          <Button variant="outline" className="w-full" onClick={onLocate} busy={locating === 'busy'} icon={<LocateFixed aria-hidden className="size-5" />} data-testid="open-locate">
            {locating === 'busy' ? t('capture.which.locating') : t('capture.open.locate')}
          </Button>
          <p className="mt-1 text-caption text-muted">{locating === 'failed' ? t('capture.open.locateFailed') : t('capture.open.locateNote')}</p>
        </div>
      )}

      {roads.length > 0 && (
        <fieldset data-testid="open-roads" data-road={kept?.code ?? ''}>
          <legend className="mb-1 text-small font-medium text-fg">{roads.length > 1 ? t('capture.open.roadMany') : t('capture.open.road')}</legend>
          <div className="flex flex-col gap-1.5">
            {[...roads.map((r) => ({ code: r.code, label: roadName(r), en: r.name !== null })), { code: NO_ROAD, label: t('capture.open.noRoad'), en: false }].map((o) => {
              const on = o.code === NO_ROAD ? road === NO_ROAD : kept?.code === o.code;
              return (
                <label
                  key={o.code || 'none'}
                  className={cn('pressable flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border px-3 py-2 text-small', on ? 'border-accent bg-accent-soft/40 text-fg' : 'border-line bg-surface text-fg')}
                  data-testid="open-road"
                  data-code={o.code}
                >
                  <input type="radio" name="open-road" value={o.code} checked={on} onChange={() => onRoad(o.code)} className="size-4 flex-none accent-[var(--accent)]" />
                  {o.code !== NO_ROAD && <Route aria-hidden className="size-4 flex-none text-muted" />}
                  <span className={cn(o.code !== NO_ROAD && 'font-medium')} lang={o.en ? 'en' : undefined}>
                    {o.label}
                  </span>
                </label>
              );
            })}
          </div>
          {roads.length > 1 && kept === null && road === null && <p className="mt-1 text-caption text-muted">{t('capture.open.roadPick')}</p>}
        </fieldset>
      )}

      {fix && (
        <div data-testid="open-place" data-place={found?.placeId ?? ''} data-state={area.kind}>
          <p className="text-small font-medium text-fg">{t('capture.open.place')}</p>
          {area.kind === 'busy' || area.kind === 'idle' ? (
            <p className="text-small text-muted">{t('capture.open.placeLooking')}</p>
          ) : area.kind === 'failed' ? (
            <p className="text-small font-medium text-st-overdue">{t('capture.open.placeFailed')}</p>
          ) : found ? (
            <p className="flex items-center gap-1.5 text-body font-semibold text-fg">
              <MapPin aria-hidden className="size-4 text-muted" />
              {placeName}
            </p>
          ) : (
            <p className="text-small font-medium text-st-overdue">{t('capture.open.placeNone')}</p>
          )}
        </div>
      )}

      {offerPosition && fix && (
        <div className="rounded-card border border-line bg-surface p-4" data-testid="open-position">
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" role="switch" checked={attach} onChange={(e) => onAttach(e.target.checked)} className="mt-1 size-5 flex-none accent-[var(--accent)]" data-testid="open-position-switch" />
            <span>
              <span className="block text-body font-semibold text-fg">{t('capture.open.position')}</span>
              <span className="block text-small text-muted">{t('capture.open.positionDetail', { m: formatNumber(accuracyWords(fix.accuracy), lang) })}</span>
            </span>
          </label>
        </div>
      )}

      <div className="rounded-card border border-line bg-surface-2 p-4" data-testid="open-leaves" data-sent={leaves.sent.join(' ')} data-kept={leaves.kept.join(' ')}>
        <h3 className="text-small font-semibold text-fg">{t('capture.open.leaves')}</h3>
        <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-small text-fg">
          {leaves.sent.map((s) => (
            <li key={s}>
              {s === 'shows'
                ? t('capture.open.sent.shows', { kind: shows ? t(`capture.shows.${shows}`) : '—' })
                : s === 'road' && kept
                  ? t('capture.open.sent.road', { road: roadName(kept) })
                  : s === 'place'
                    ? t('capture.open.sent.place', { place: placeName ?? '—' })
                    : t(`capture.open.sent.${s as 'photo' | 'position' | 'photoPlace'}`)}
            </li>
          ))}
        </ul>
        {leaves.kept.length > 0 && (
          <>
            <h3 className="mt-3 text-small font-semibold text-fg">{t('capture.open.kept')}</h3>
            <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-small text-fg">
              {leaves.kept.map((k) => (
                <li key={k}>{t(`capture.open.kept.${k}`)}</li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-3 text-caption text-muted">{t('capture.open.after')}</p>
      </div>
    </section>
  );
}
