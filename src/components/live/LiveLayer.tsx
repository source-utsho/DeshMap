'use client';

// The live map on the map route (docs/DESIGN.md "Live map"): following, the dot and its heading cone
// (./follow.ts), and on the screen the boundary notice, "Back to me", the "Find it" chip, the rough-
// position line and the compass's calibration hint. Loaded on demand (the map route's budget): the
// round button in the shell mounts it, or a visit on a device that allowed location before.

import { MapPin, MapPinPlus, Navigation, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import type { NearMeFound, PlaceChoice } from '@/components/shell/home-context';
import { Button } from '@/components/ui/Button';
import type { SheetStop } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { isPlaceTier, placeName, type AnyPlaceTier, type Lang } from '@/lib/i18n';
import type { Translator } from '@/lib/i18n/core';
import type { MapController, MapPadding } from '@/lib/map/controller';
import type { NearPlace } from '@/lib/map/nearme';
import { useTheme } from '@/lib/theme/client';
import type { Found } from './area';
import { buzz } from './buzz';
import { LiveFollow, type AreaCounts } from './follow';
import { spokenDistance } from './geo-math';
import css from './live.module.css';

// The Find it list (X4, docs/DESIGN.md "Capture and Find it"): loaded only when the chip is pressed.
const FindIt = lazy(() => import('@/components/capture/FindIt').then((m) => ({ default: m.FindIt })));
import type { LiveHandle, LiveHow, LivePending, LiveState, LiveTrouble } from './start';

export { askCompass } from './permissions';

export interface LiveLayerProps {
  /** The map, once it is on screen (null until then). */
  controllerRef: RefObject<MapController | null> | null;
  /** What the sheet and the controls cover: the dot sits two thirds down what is left. */
  padding: MapPadding;
  /** A press that came before this code: acted on when the map is ready. */
  pendingRef: RefObject<LivePending | null>;
  /** Filled with what the shell may ask of the live layer. */
  handleRef: RefObject<LiveHandle | null>;
  onState(state: LiveState): void;
  /** The shell's: chooses a place (`fly: false` keeps the camera on the visitor). */
  selectPlace(choice: PlaceChoice, options?: { stop?: SheetStop; fly?: boolean }): void;
  /** The shell's place picker, with a line saying why it opened. */
  openPicker(notice: string | null): void;
  /** The near-me card on the place's sheet (what was found, and the union walked into since). */
  setNearMeFound: Dispatch<SetStateAction<NearMeFound | null>>;
  /** Opens the last place: what a visit does when it cannot follow by itself. */
  restoreLastRef: RefObject<() => void>;
}

const tierOf = (tier: string, fallback: AnyPlaceTier): AnyPlaceTier => (isPlaceTier(tier) ? tier : fallback);

interface Notice {
  area: NearPlace;
  probably: boolean;
  /** Each notice is its own: the same place said again (after ten minutes) restarts its timer. */
  key: number;
}

const NOTICE_MS = 6000;

/**
 * The legend's height (src/components/map/MapLegend.tsx, `data-map-overlay`): "Back to me" and the
 * "Find it" chip stand just above it, at the foot of the map, where nothing else is.
 */
function useLegendHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const legend = document.querySelector<HTMLElement>('[data-testid=map-legend]');
    if (!legend) return;
    // An observer reports the size once when it starts, then on every change.
    const observer = new ResizeObserver(() => setHeight(legend.offsetHeight));
    observer.observe(legend);
    return () => observer.disconnect();
  }, []);
  return height;
}
const CALIBRATED_KEY = 'deshmap.live.calibrationHint';

function sessionFlag(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function setSessionFlag(key: string): void {
  try {
    window.sessionStorage.setItem(key, '1');
  } catch {
    // Not kept: the hint may show once more in this visit.
  }
}

function areaName(place: NearPlace, lang: Lang, form: 'plain' | 'in'): string {
  return placeName({ tier: isPlaceTier(place.tier) ? place.tier : 'union', nameBn: place.nameBn, nameEn: place.nameEn }, lang, form);
}

/** "± ১৫০ মিটার": the accuracy said as DESIGN says distances, rounded, never exact. */
function spoken(metres: number, t: Translator): string {
  const d = spokenDistance(metres);
  if (d.kind === 'near') return t('live.distance.near');
  return d.kind === 'm' ? t('live.distance.m', { n: d.value }) : t('live.distance.km', { n: d.value });
}

export function LiveLayer({ controllerRef, padding, pendingRef, handleRef, onState, selectPlace, openPicker, setNearMeFound, restoreLastRef }: LiveLayerProps) {
  const { lang, t } = useI18n();
  const toast = useToast();

  // The first fix: the place it is in is selected, as "near me" always did, and its sheet carries the
  // near-me card; the camera follows the dot instead of framing the place.
  const onFound = (found: Found, how: LiveHow) => {
    setNearMeFound({
      placeId: found.place.placeId,
      union: found.union ? { placeId: found.union.placeId, tier: tierOf(found.union.tier, 'union'), nameBn: found.union.nameBn, nameEn: found.union.nameEn } : null,
      approximate: found.approximate,
    });
    // A visit that started following by itself keeps the map in view (the first screen is the live map).
    selectPlace({ placeId: found.place.placeId, tier: tierOf(found.place.tier, 'upazila'), nameBn: found.place.nameBn, nameEn: found.place.nameEn }, { stop: how === 'auto' ? 'peek' : 'half', fly: false });
  };

  const onTrouble = (kind: LiveTrouble) => {
    if (kind === 'quiet') return restoreLastRef.current();
    if (kind === 'failed') return toast(t('map.nearMe.failed'));
    if (kind === 'outside') return openPicker(t('map.nearMe.outside'));
    if (kind === 'unsupported') return openPicker(t('map.nearMe.unsupported'));
    // No fix in time (indoors, no signal) is not a refusal: no advice to allow what was allowed.
    openPicker(`${t('map.nearMe.denied')} ${t(kind === 'unavailable' ? 'live.unavailable.later' : 'live.denied.later')}`);
  };

  // Walking on, the near-me card names the union the phone is in now (none once the visitor has left
  // that upazila: the card then keeps its privacy line and "wrong place?"), in the notice's words:
  // "now" when the crossing rules took it with the accuracy circle inside, else "probably".
  const onArea = (place: NearPlace | null, upazilaId: string | null, sure: boolean) =>
    setNearMeFound((found) => {
      if (!found || !place) return found;
      if (found.placeId !== upazilaId) return found.union ? { ...found, union: null } : found;
      if (found.union?.placeId === place.placeId && Boolean(found.union.sure) === sure) return found;
      return { ...found, union: { placeId: place.placeId, tier: tierOf(place.tier, 'union'), nameBn: place.nameBn, nameEn: place.nameEn, sure }, approximate: false };
    });

  // "See" on the notice, or the "Find it" chip: that place's sheet, the camera staying on the visitor.
  const onSee = (place: NearPlace) => selectPlace({ placeId: place.placeId, tier: tierOf(place.tier, 'union'), nameBn: place.nameBn, nameEn: place.nameEn }, { stop: 'half', fly: false });

  const theme = useTheme();
  const follow = useRef<LiveFollow | null>(null);
  const [state, setState] = useState<LiveState>('off');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [area, setArea] = useState<NearPlace | null>(null);
  const [counts, setCounts] = useState<{ placeId: string; counts: AreaCounts } | null>(null);
  const [rough, setRough] = useState<number | null>(null);
  const [findIt, setFindIt] = useState<{ current: string; context: ReturnType<LiveFollow['findItContext']> } | null>(null);
  const [poor, setPoor] = useState(false);
  const [hintDone, setHintDone] = useState(() => sessionFlag(CALIBRATED_KEY));
  const legendHeight = useLegendHeight();

  const latest = useRef({ padding, theme, onState, onFound, onTrouble, onArea, area });
  useEffect(() => {
    latest.current = { padding, theme, onState, onFound, onTrouble, onArea, area };
  });

  useEffect(() => {
    const controller = controllerRef?.current;
    if (!controller) return;
    const readCounts = () => {
      const place = latest.current.area;
      const next = place ? follow.current?.counts(place.placeId) : null;
      setCounts((prev) => {
        if (!place || !next) return prev && place && prev.placeId === place.placeId ? prev : null;
        if (prev && prev.placeId === place.placeId && prev.counts.works === next.works && prev.counts.unknown === next.unknown) return prev;
        return { placeId: place.placeId, counts: next };
      });
    };
    const f = new LiveFollow(controller, latest.current.padding, latest.current.theme, {
      state: (s) => {
        setState(s);
        latest.current.onState(s);
      },
      found: (found, how) => latest.current.onFound(found, how),
      trouble: (kind) => latest.current.onTrouble(kind),
      crossing: ({ area: place, probably, first }) => {
        setNotice({ area: place, probably, key: performance.now() });
        if (!first) buzz();
      },
      area: (place, upazilaId, sure) => {
        latest.current.area = place;
        setArea(place);
        readCounts();
        latest.current.onArea(place, upazilaId, sure);
      },
      tiles: readCounts,
      rough: (accuracy) => {
        const d = accuracy === null ? null : spokenDistance(accuracy);
        setRough(d === null ? null : d.kind === 'km' ? d.value * 1000 : d.kind === 'm' ? d.value : 0);
      },
      compassPoor: setPoor,
    });
    follow.current = f;
    const press = (how: LiveHow, compass: Promise<boolean> | null) => (how === 'tap' ? f.tap(compass) : f.start(how, compass));
    handleRef.current = { press, release: () => f.release() };
    const first = pendingRef.current;
    pendingRef.current = null;
    if (first) press(first.how, first.compass);
    return () => {
      // Torn down before the press was answered (React's development double run, or the map
      // replaced): the press waits for the next layer, as it waited for this one.
      if (first && !f.answered) pendingRef.current = first;
      f.destroy();
      follow.current = null;
      handleRef.current = null;
    };
  }, [controllerRef, handleRef, pendingRef]);

  useEffect(() => {
    follow.current?.setPadding(padding);
  }, [padding]);

  useEffect(() => {
    follow.current?.setTheme(theme);
  }, [theme]);

  const on = state !== 'off' && state !== 'locating';
  const areaCounts = area && counts?.placeId === area.placeId ? counts.counts : null;
  const showHint = on && poor && !hintDone;
  useEffect(() => {
    if (showHint) setSessionFlag(CALIBRATED_KEY);
  }, [showHint]);
  // A card under the search pill came or went: the dot (and its cone) keep clear of it.
  const cards = `${on && rough !== null}${on && notice ? notice.key : ''}${showHint}`;
  useEffect(() => {
    follow.current?.overlaysMoved();
  }, [cards]);

  // Above the legend: it stands 1.75 rem over the sheet on a phone, 1.5 rem over the map's foot on a wide screen.
  const aboveLegend = { '--legend-h': `${legendHeight}px` } as CSSProperties;

  return (
    <>
      <div className="pointer-events-none absolute inset-x-3 top-[calc(4.25rem+max(env(safe-area-inset-top,0px),var(--offline-banner-height,0px)))] z-20 flex flex-col items-stretch gap-2 lg:right-auto lg:left-[calc(var(--panel-width)+1rem)] lg:w-[28rem]">
        {on && rough !== null && (
          <p className="self-start rounded-full bg-surface px-3 py-1 text-small text-fg shadow-float" data-live-card data-testid="live-rough">
            {t('live.rough', { distance: spoken(rough, t) })}
          </p>
        )}
        {/* Polite: a screen reader says the place when it is done speaking. */}
        <div role="status" aria-live="polite" className="contents">
          {on && notice && (
            <LiveNotice
              key={notice.key}
              text={notice.probably ? t('live.notice.probably', { place: areaName(notice.area, lang, 'in') }) : t('live.notice.in', { place: areaName(notice.area, lang, 'in') })}
              works={area?.placeId === notice.area.placeId && areaCounts ? (areaCounts.works > 0 ? t('live.notice.works', { works: t('common.count.works', { n: areaCounts.works }) }) : t('live.notice.none')) : null}
              onSee={() => {
                onSee(notice.area);
                setNotice(null);
              }}
              onClose={() => setNotice(null)}
            />
          )}
        </div>
        {showHint && (
          <div className="pointer-events-auto flex items-center gap-3 rounded-card border border-line bg-surface p-3 shadow-float" data-live-card data-testid="live-calibrate">
            <FigureEight />
            <div className="min-w-0 flex-1">
              <p className="text-small font-semibold text-fg">{t('live.calibrate.title')}</p>
              <p className="text-small text-muted">{t('live.calibrate.body')}</p>
            </div>
            <button type="button" onClick={() => setHintDone(true)} className="pressable tap inline-flex min-h-11 items-center rounded-full px-3 text-small font-medium text-accent">
              {t('live.calibrate.close')}
            </button>
          </div>
        )}
      </div>

      {state === 'free' && (
        <button
          type="button"
          onClick={() => follow.current?.resume()}
          style={aboveLegend}
          className="pressable absolute right-[calc(0.75rem+env(safe-area-inset-right,0px))] bottom-[calc(var(--sheet-cover)+2.25rem+var(--legend-h))] z-20 inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-small font-medium text-fg shadow-float transition-[bottom] duration-300 ease-(--ease-settle) lg:bottom-6"
          data-testid="live-back"
        >
          <Navigation aria-hidden className="size-5 text-accent" />
          {t('live.backToMe')}
        </button>
      )}

      {on && area && areaCounts && areaCounts.unknown > 0 && (
        <button
          type="button"
          onClick={() => setFindIt({ current: area.placeId, context: follow.current?.findItContext() ?? null })}
          aria-label={t('live.findIt.label', { n: areaCounts.unknown })}
          style={aboveLegend}
          className="pressable absolute bottom-[calc(var(--sheet-cover)+2.25rem+var(--legend-h))] left-[calc(0.75rem+env(safe-area-inset-left,0px))] z-20 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-small font-medium text-fg shadow-float transition-[bottom] duration-300 ease-(--ease-settle) lg:bottom-[calc(2rem+var(--legend-h))] lg:left-[calc(var(--panel-width)+1rem)]"
          data-testid="live-find"
        >
          <MapPinPlus aria-hidden className="size-4 text-accent" />
          {t('live.findIt', { n: areaCounts.unknown })}
        </button>
      )}
      {findIt && (
        <Suspense fallback={null}>
          <FindIt current={findIt.current} context={findIt.context} onClose={() => setFindIt(null)} />
        </Suspense>
      )}
    </>
  );
}

/** The boundary notice: leaves by itself after 6 s, but not while a finger or the focus is on it. */
function LiveNotice({ text, works, onSee, onClose }: { text: string; works: string | null; onSee: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const [held, setHeld] = useState(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => close.current(), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [held]);

  return (
    <div
      className={`pointer-events-auto flex items-start gap-2.5 rounded-card border border-line bg-surface py-2 pr-1 pl-3 shadow-float ${css.slide}`}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onTouchStart={() => setHeld(true)}
      onTouchEnd={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
      }}
      data-live-card
      data-testid="live-notice"
    >
      <MapPin aria-hidden className="mt-1 size-5 flex-none text-river" />
      <p className="min-w-0 flex-1 py-1 text-body text-fg">
        <span className="font-semibold">{text}</span>
        {works && <span> — {works}</span>}
      </p>
      <Button variant="soft" className="min-h-11 px-3 text-small" onClick={onSee} data-testid="live-notice-see">
        {t('live.notice.see')}
      </Button>
      <button type="button" onClick={onClose} aria-label={t('live.notice.close')} className="pressable tap inline-flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-surface-2">
        <X aria-hidden className="size-5" />
      </button>
    </div>
  );
}

/** A still drawing of a figure of eight with an arrow: never animated (DESIGN "Camera view"). */
function FigureEight() {
  return (
    <svg aria-hidden viewBox="0 0 48 32" className="h-8 w-12 flex-none text-river" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M24 16c-5-6-9-10-14-10a10 10 0 0 0 0 20c5 0 9-4 14-10s9-10 14-10a10 10 0 0 1 0 20c-5 0-9-4-14-10" />
      <path d="M34 4l4 2-3 3.5" />
    </svg>
  );
}
