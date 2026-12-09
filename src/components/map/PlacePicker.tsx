'use client';

import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button, IconButton } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { isPlaceTier, placeName, type AnyPlaceTier } from '@/lib/i18n';
import type { BBox } from '@/lib/map/config';
import type { GeoFileJson, GeoPlaceJson } from '@/lib/map/geo-codec';
import { GEO_DIR } from '@/lib/map/geo-files';
import { MapDialog } from './MapDialog';

export interface PickedPlace {
  placeId: string;
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
  bbox: BBox | null;
}

export interface PlacePickerProps {
  open: boolean;
  onClose: () => void;
  onPick: (place: PickedPlace) => void;
  /** Opens the search overlay instead. */
  onSearch: () => void;
  /** Why the picker opened (location refused, outside Bangladesh), shown above the list. */
  notice?: string | null;
}

let placesFile: Promise<GeoPlaceJson[]> | null = null;

function loadPlaces(): Promise<GeoPlaceJson[]> {
  placesFile ??= fetch(`${GEO_DIR}/places.json`, { credentials: 'same-origin' })
    .then((r) => {
      if (!r.ok) throw new Error(`places ${r.status}`);
      return r.json() as Promise<GeoFileJson>;
    })
    .then((f) => f.places);
  placesFile.catch(() => (placesFile = null));
  return placesFile;
}

const picked = (p: GeoPlaceJson): PickedPlace => ({ placeId: p.id, tier: isPlaceTier(p.t) ? p.t : 'upazila', nameBn: p.bn, nameEn: p.en, bbox: p.b });

/**
 * The way to every place without location or typing (docs/SPEC.md §1: "with location refused
 * everything is still reachable"): division › district › upazila, each step with "all of" the place
 * above, and search for anything else.
 */
export function PlacePicker({ open, onClose, onPick, onSearch, notice }: PlacePickerProps) {
  const { lang, t } = useI18n();
  const [places, setPlaces] = useState<GeoPlaceJson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [path, setPath] = useState<GeoPlaceJson[]>([]);

  useEffect(() => {
    if (!open || places) return;
    let live = true;
    loadPlaces()
      .then((list) => live && setPlaces(list))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, places, attempt]);

  const collator = useMemo(() => new Intl.Collator(lang === 'bn' ? 'bn' : 'en'), [lang]);
  const parent = path[path.length - 1] ?? null;
  const items = useMemo(() => {
    if (!places) return [];
    const children = places.filter((p) => (parent ? p.p === parent.id : p.t === 'division'));
    // An upazila's own name first, the city corporations after them.
    return children.sort((a, b) => Number(a.t === 'city_corporation') - Number(b.t === 'city_corporation') || collator.compare(lang === 'bn' ? a.bn : a.en, lang === 'bn' ? b.bn : b.en));
  }, [places, parent, collator, lang]);

  const close = () => {
    setPath([]);
    onClose();
  };
  const pick = (p: GeoPlaceJson) => {
    setPath([]);
    onPick(picked(p));
  };
  const name = (p: GeoPlaceJson, form: 'plain' | 'of' = 'plain') => placeName({ tier: isPlaceTier(p.t) ? p.t : 'upazila', nameBn: p.bn, nameEn: p.en }, lang, form);
  const title = !parent ? t('map.picker.title') : parent.t === 'division' ? t('map.picker.step.district', { place: name(parent, 'of') }) : t('map.picker.step.upazila', { place: name(parent, 'of') });

  return (
    <MapDialog
      open={open}
      onClose={close}
      title={title}
      closeLabel={t('map.picker.close')}
      testId="place-picker"
      placement="centre"
      leading={
        parent ? (
          <IconButton label={t('map.picker.back')} onClick={() => setPath(path.slice(0, -1))} data-testid="picker-back">
            <ChevronLeft aria-hidden className="size-5" />
          </IconButton>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 px-4 pt-3 pb-5">
        {notice && !parent && (
          <p role="status" className="rounded-card border border-line bg-surface-2 px-3.5 py-2.5 text-small text-fg" data-testid="picker-notice">
            {notice}
          </p>
        )}
        {!parent && (
          <Button variant="outline" icon={<Search aria-hidden className="size-5" />} onClick={onSearch} className="justify-start" data-autofocus>
            {t('map.picker.search')}
          </Button>
        )}

        {!places && !failed && (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">{t('map.picker.loading')}</span>
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
          </div>
        )}
        {failed && (
          <div role="alert" className="flex flex-col items-start gap-2 rounded-card border border-dashed border-line px-4 py-3">
            <p className="text-small text-muted">{t('map.picker.error')}</p>
            <Button
              variant="outline"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              {t('map.picker.retry')}
            </Button>
          </div>
        )}

        {places && (
          <>
            {!parent && <h3 className="pt-1 text-small font-medium text-muted">{t('map.picker.step.division')}</h3>}
            <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-surface" data-testid="picker-list">
              {parent && (
                <li>
                  <button type="button" onClick={() => pick(parent)} className="pressable flex min-h-12 w-full items-center gap-2 px-4 py-2.5 text-left text-body font-semibold text-accent hover:bg-surface-2" data-autofocus>
                    {t('map.picker.whole', { place: name(parent) })}
                  </button>
                </li>
              )}
              {items.map((p) => {
                const deeper = p.t === 'division' || p.t === 'district';
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      data-place={p.id}
                      onClick={() => (deeper ? setPath([...path, p]) : pick(p))}
                      className="pressable flex min-h-12 w-full items-center gap-2 px-4 py-2.5 text-left text-body text-fg hover:bg-surface-2"
                    >
                      <span className="min-w-0 flex-1">{p.t === 'division' || p.t === 'city_corporation' ? name(p) : lang === 'bn' ? p.bn : p.en}</span>
                      {deeper && <ChevronRight aria-hidden className="size-5 flex-none text-muted" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </MapDialog>
  );
}
