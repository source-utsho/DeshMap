'use client';

import { Layers, Navigation, Search } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { FeedSkeleton } from '@/components/feed/FeedSkeleton';
import { liveAllowed, type LiveHandle, type LiveHow, type LivePending, type LiveState } from '@/components/live/start';
import { MapView } from '@/components/map/MapView';
import type { PickedPlace } from '@/components/map/PlacePicker';
import { useI18n } from '@/components/providers/I18nProvider';
import { IconButton } from '@/components/ui/Button';
import { Mark } from '@/components/ui/Mark';
import { OfflineBanner, useOffline } from '@/components/ui/OfflineBanner';
import { Sheet, type SheetCover, type SheetStop } from '@/components/ui/Sheet';
import { Skeleton } from '@/components/ui/Skeleton';
import { partOr } from '@/components/ui/lazy-part';
import { useToast } from '@/components/ui/Toast';
import type { FeedFilters } from '@/lib/data/filter-params';
import { placeName } from '@/lib/i18n';
import type { MapController, MapPadding } from '@/lib/map/controller';
import { homeHref } from '@/lib/map/home-link';
import { activeFilterCount, type HomeView } from '@/lib/map/home-view';
import { readLastPlace, saveLastPlace, startPlace, takeRestore, type Signup } from '@/lib/map/last-place';
import type { Metric } from '@/lib/map/metric';
import type { MapFonts } from '@/lib/map/style';
import type { NowFirstData } from '@/lib/now/client';
import { zoomTier, type ZoomTier } from '@/lib/map/tiers';
import { HomeContext, type HomeActions, type NearMeFound, type PlaceChoice } from './home-context';
import type { OpenStory } from './Panes';
import { preloadPlaceActions } from './HomeSheetLazy';

export interface HomeShellProps {
  /** Tile URL template of the basemap. */
  tiles: string;
  fonts: MapFonts;
  /** What is selected and how the map is filtered, as the server rendered it. */
  view: HomeView;
  /** Always visible at the top of the sheet: the place name and a one-line summary. */
  sheetHeader: ReactNode;
  /** The sheet's content (the feed). */
  children: ReactNode;
  /** The rail of the three panes (PaneRail.tsx, server HTML). */
  rail?: ReactNode;
  /** The map's credits (MapAttribution.tsx, server HTML). */
  attribution?: ReactNode;
  /** DESHMAP_NET_PAGES_FEED is on (src/lib/switches.ts): Panes shows the feed pane. */
  network?: boolean;
  /** The feed's first page as server HTML (NowFirst.tsx), shown until the feed pane is on screen. */
  feedFirst?: ReactNode;
  /** The same page as data, handed to the feed pane so it starts from it. */
  nowFirst?: NowFirstData;
  /** Network step 2, only while DESHMAP_NET_SIGNUP is on: the member's start place, and for FeedPane. */
  signup?: Signup;
}

// The panels load when first opened: they are not needed to read the map, and the first load of
// the map route has a budget (docs/DESIGN.md "Performance budget").
// Fetched once the page is idle too, so they open at once and the service worker has them for a
// visit without internet; a part whose code cannot be fetched says so and the map stays (partOr).
const loadFilterPanel = () => import('@/components/map/FilterPanel').then((m) => m.FilterPanel);
const loadPlacePicker = () => import('@/components/map/PlacePicker').then((m) => m.PlacePicker);
const FilterPanel = dynamic(partOr(loadFilterPanel), { ssr: false });
const PlacePicker = dynamic(partOr(loadPlacePicker), { ssr: false });
// The search overlay shows nothing until the pill is pressed: its code loads once the page has
// started, not with the first load (docs/DESIGN.md "Performance budget"; integration, 9 Dec 2026).
const SearchOverlay = dynamic(partOr(() => import('@/components/search/SearchOverlay').then((m) => m.SearchOverlay)), { ssr: false });
// The legend shows nothing until the map is on screen (it needs the tier the map shades at), and
// the map's own code comes after first paint: so does the legend's, fetched as the page starts.
const MapLegend = dynamic(partOr(() => import('@/components/map/MapLegend').then((m) => m.MapLegend)), { ssr: false });
// The live map (round 2: following, the heading cone, the boundary notice; src/components/live) loads
// when the round button is first pressed, or on a visit that starts following by itself.
// Its module is kept once loaded: a press asks for the iPhone's compass through it, synchronously.
let liveCode: typeof import('@/components/live/LiveLayer') | null = null;
const loadLive = () =>
  import('@/components/live/LiveLayer').then((m) => {
    liveCode = m;
    return m.LiveLayer;
  });
const LiveLayer = dynamic(partOr(loadLive), { ssr: false });
// The three panes (stories ← map → camera; src/components/shell/Panes.tsx) load once the page has
// started: the rail works as plain links until then.
const Panes = dynamic(partOr(() => import('./Panes').then((m) => m.Panes)), { ssr: false });

function preloadParts(): void {
  preloadPlaceActions();
  // Not on a connection the visitor asked to spare.
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  loadFilterPanel().catch(() => {});
  loadPlacePicker().catch(() => {});
  loadLive().catch(() => {});
}

/** Room the search pill takes at the top of the map, so a place the camera moves to is not under it. */
const TOP_CHROME = 76;
/** The offline notice, one line (src/components/ui/OfflineBanner.tsx): the pill moves down by this much. */
const OFFLINE_NOTICE = 32;

/** A place on its way: shown in the header the moment it is tapped, before its feed arrives. */
interface Opening {
  placeId: string;
  name: string | null;
}

/**
 * The frame of the map route (docs/DESIGN.md "Layout"): full-bleed map, the sheet over it, a search
 * pill and the near-me button on top, the layers button and the legend above the sheet. Nothing
 * else floats. From 1024px the sheet is a left panel and the map takes the rest.
 *
 * What is selected lives in the URL (src/lib/map/home-url.ts): a tap on the map, a place picked,
 * "near me" — each is a navigation the server renders the sheet for, while the map stays (it is
 * never rebuilt by a navigation) and moves at once.
 */
export function HomeShell({ tiles, fonts, view, sheetHeader, children, rail, attribution, network = false, feedFirst, nowFirst, signup }: HomeShellProps) {
  const { lang, t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const controller = useRef<MapController | null>(null);
  const [ready, setReady] = useState(false);
  // The server's copy of the feed's first page stays up until Panes has the feed pane on screen.
  const [firstUp, setFirstUp] = useState(true);
  const firstGone = useCallback(() => setFirstUp(false), []);
  // The country starts at peek: the whole country on the map. Its first line names the round
  // near-me button at the top (review round 1: it named a button no one could see).
  const [stop, setStop] = useState<SheetStop>(view.kind === 'country' ? 'peek' : 'half');
  const [cover, setCover] = useState<SheetCover>({ bottom: 96, left: 0 });
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [picker, setPicker] = useState<{ open: boolean; notice: string | null }>({ open: false, notice: null });
  const [opening, setOpening] = useState<Opening | null>(null);
  const [nearMeFound, setNearMeFound] = useState<NearMeFound | null>(null);
  // The live map: mounted on the first press of the round button (its code loads then), or by a
  // visit on a device that allowed location before. A press before the code is here waits in `livePending`.
  const [liveMounted, setLiveMounted] = useState(false);
  const [liveState, setLiveState] = useState<LiveState>('off');
  const live = useRef<LiveHandle | null>(null);
  // On a phone a pin or a line opens its story (Panes fills this once loaded).
  const story = useRef<OpenStory | null>(null);
  const livePending = useRef<LivePending | null>(null);
  const [tier, setTier] = useState<ZoomTier | null>(null);
  const searchPill = useRef<HTMLButtonElement>(null);
  const offline = useOffline();

  // The metric switches at once: the tiles carry every metric's shading, so only the URL is told.
  const [metric, setMetric] = useState<Metric>(view.metric);
  const [metricSeen, setMetricSeen] = useState(view.metric);
  if (metricSeen !== view.metric) {
    setMetricSeen(view.metric);
    setMetric(view.metric);
  }

  // Focus goes back to the pill the overlay was opened from.
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    searchPill.current?.focus();
  }, []);

  // On wide screens the map starts where the panel ends, so only the top needs keeping clear.
  const top = TOP_CHROME + (offline ? OFFLINE_NOTICE : 0);
  const padding = useMemo<MapPadding>(() => ({ top, right: 0, bottom: cover.bottom, left: 0 }), [top, cover.bottom]);

  // The newest of these, for handlers registered once on the map (a language switch must reach them).
  const viewRef = useRef(view);
  const metricRef = useRef(metric);
  const langRef = useRef(lang);
  useEffect(() => {
    viewRef.current = view;
    metricRef.current = metric;
    langRef.current = lang;
  });

  // A place's follow and share buttons are not in the first load (HomeSheetLazy): fetch them once
  // the page is idle, so a place's sheet never waits for them.
  useEffect(() => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(preloadParts, { timeout: 4000 });
    else window.setTimeout(preloadParts, 2000);
  }, []);

  const navigate = useCallback(
    (href: string, how: 'push' | 'replace' = 'push', quiet = false) => {
      const go = () => startTransition(() => (how === 'push' ? router.push(href, { scroll: false }) : router.replace(href, { scroll: false })));
      if (navigator.onLine || !('caches' in window)) return go();
      // Offline, a map address never saved on this device would replace the map with "this page is
      // not saved yet": the map stays and a toast says so instead (review round 3).
      void caches.match(href, { ignoreVary: true }).then(
        (saved) => {
          if (saved) return go();
          setOpening(null);
          if (!quiet) toast(t('map.offline.notSaved'));
        },
        go,
      );
    },
    [router, t, toast],
  );

  /* ───────────── choosing ───────────── */

  /** The place the camera was last sent to, so a navigation that confirms a tap does not move it again. */
  const flown = useRef<string | null | undefined>(undefined);

  const selectPlace = useCallback(
    (choice: PlaceChoice, options: { stop?: SheetStop; fly?: boolean } = {}) => {
      const current = viewRef.current;
      // The live map keeps the camera on the visitor: its own choices select a place without flying.
      if (options.fly === false) flown.current = choice.placeId;
      else if (choice.bbox && controller.current) {
        live.current?.release();
        controller.current.flyToPlace({ placeId: choice.placeId, tier: choice.tier, bbox: choice.bbox });
        flown.current = choice.placeId;
      }
      if (options.stop) setStop(options.stop);
      if (current.kind === 'place' && current.place?.placeId === choice.placeId) return;
      const name = choice.tier && (choice.nameBn || choice.nameEn) ? placeName({ tier: choice.tier, nameBn: choice.nameBn ?? '', nameEn: choice.nameEn ?? '' }, langRef.current) : null;
      setOpening({ placeId: choice.placeId, name });
      navigate(homeHref({ place: choice.placeId, filters: current.filters, metric: metricRef.current }));
    },
    [navigate],
  );

  const pick = useCallback(
    (place: PickedPlace) => {
      setPicker({ open: false, notice: null });
      selectPlace(place, { stop: 'half' });
    },
    [selectPlace],
  );

  const openPicker = useCallback((notice: string | null = null) => setPicker({ open: true, notice }), []);

  /* ───────────── the live map ("near me" that follows: src/components/live) ───────────── */

  /** The round button (`tap`: off → following → turning with you → off) or "near me" elsewhere (`start`). */
  const liveTap = useCallback((how: LiveHow) => {
    // Inside the press itself: an iPhone asks for the compass only from a gesture.
    const compass = liveCode?.askCompass() ?? null;
    if (live.current) return live.current.press(how, compass);
    livePending.current = { how, compass };
    setLiveMounted(true);
  }, []);

  // What the live layer does with what it finds (the place selected, the near-me card, the picker
  // when location is refused) lives in its own chunk (src/components/live/LiveLayer.tsx): the map
  // route's first load has no bytes to spare. A visit that cannot follow by itself opens the last place.
  const restoreLast = useRef<() => void>(() => {});

  const applyFilters = useCallback(
    (filters: FeedFilters) => {
      const current = viewRef.current;
      navigate(homeHref({ place: current.place?.placeId ?? null, work: current.work?.recordId ?? null, filters, metric: metricRef.current }), 'replace');
    },
    [navigate],
  );

  const changeMetric = useCallback((next: Metric) => {
    setMetric(next);
    const current = viewRef.current;
    // Only the address changes: no server round trip for a change the tiles already hold.
    window.history.replaceState(null, '', homeHref({ place: current.place?.placeId ?? null, work: current.work?.recordId ?? null, filters: current.filters, metric: next }));
  }, []);

  /* ───────────── the map ───────────── */

  const onReady = useCallback(
    (created: MapController) => {
      controller.current = created;
      created.on('placeClick', (click) => {
        // The tile's name is in the map's language.
        const bn = langRef.current === 'bn';
        selectPlace({ placeId: click.placeId, tier: click.tier, nameBn: bn ? click.name : undefined, nameEn: bn ? undefined : click.name, bbox: click.bbox });
      });
      created.on('workClick', (click) => {
        if (story.current?.(click.recordId)) return;
        const current = viewRef.current;
        if (current.work?.recordId === click.recordId) return;
        flown.current = current.place?.placeId ?? null;
        setStop('half');
        navigate(homeHref({ place: current.place?.placeId ?? null, work: click.recordId, filters: current.filters, metric: metricRef.current }));
      });
      created.on('zoom', (zoom) => setTier(zoomTier(zoom)));
      setTier(zoomTier(created.getMap().getZoom()));
      setReady(true);
    },
    [navigate, selectPlace],
  );

  // The map follows the page: selection, filters, data version, metric — and the camera, once per place.
  useEffect(() => {
    const map = controller.current;
    if (!ready || !map) return;
    map.setDataVersion(view.version);
    map.setFilters({ ...view.filters, metric });
    map.setSelectedPlace(view.place?.placeId ?? null);
    map.setSelectedWork(view.work?.recordId ?? null);
    map.setSelectedChip(view.chip);
    map.setAbout(view.about !== null);
  }, [ready, view, metric]);

  useEffect(() => {
    const map = controller.current;
    if (!ready || !map) return;
    const first = flown.current === undefined;
    const target = view.place?.placeId ?? null;
    if (view.kind === 'work' && view.work?.bbox && first) {
      map.flyToPlace({ bbox: view.work.bbox, instant: true });
      flown.current = target;
      return;
    }
    if (target === flown.current) return;
    // The address moved the camera elsewhere (Back, a link): the live map lets go of it.
    live.current?.release();
    if (view.place && (view.place.bbox || view.place.centre)) map.flyToPlace({ placeId: target ?? undefined, tier: view.place.tier, bbox: view.place.bbox, centre: view.place.centre, instant: first });
    else if (!view.place && !first) map.resetView();
    flown.current = target;
  }, [ready, view]);

  // The header of a place on its way is dropped once its own page is there.
  const [openingFor, setOpeningFor] = useState(view);
  if (openingFor !== view) {
    setOpeningFor(view);
    if (opening && (view.place?.placeId === opening.placeId || !pending)) setOpening(null);
  }

  /* ───────────── remembering the place, on the device ───────────── */

  useEffect(() => {
    const place = view.place;
    if (place) saveLastPlace({ placeId: place.placeId, tier: place.tier, nameBn: place.nameBn, nameEn: place.nameEn, bbox: place.bbox });
  }, [view.place]);

  useEffect(() => {
    // Once, on arrival at a bare map address: open the place the visitor looked at last time.
    // An address that names a place counts as this visit's place too: closing it later (offline that
    // is a full page load of the bare map) must not bring it back (review round 3).
    if (!takeRestore(new URLSearchParams(window.location.search))) return;
    // A signed-in member's area (B16) comes ahead of the device's last place and of the live map.
    const given = signup?.start;
    restoreLast.current = () => {
      const last = startPlace(given, readLastPlace());
      if (!last || viewRef.current.place) return;
      setStop('half');
      setOpening({ placeId: last.placeId, name: placeName(last, lang) });
      navigate(homeHref({ place: last.placeId, filters: viewRef.current.filters, metric: metricRef.current }), 'replace', true);
    };
    // A device that allowed location before opens on the live map, following (never asking: the
    // live layer starts only if the browser still says "granted", else it opens the last place).
    if (!given && liveAllowed()) liveTap('auto');
    else restoreLast.current();
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ───────────── where the sheet stood, for Back and "back to the map" (this visit only) ───────────── */

  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });
  const sheetBody = () => document.querySelector<HTMLElement>('[data-testid="sheet"] .dm-sheet-body');
  const here = () => window.location.pathname + window.location.search;
  // While a saved position is being put back, the half-built sheet is not saved over it. The
  // memory's code loads after the page has started (the map route's JS budget).
  const restoring = useRef(false);
  const memory = useRef<typeof import('@/lib/map/map-return') | null>(null);
  const keepPosition = useCallback(() => {
    if (!restoring.current) memory.current?.saveSheetPosition(here(), { stop: stopRef.current, scrollTop: sheetBody()?.scrollTop ?? 0 });
  }, []);

  useEffect(() => {
    // Once, on arrival by the browser's Back or by "back to the map": the sheet as it was left.
    let live = true;
    void import('@/lib/map/map-return').then((m) => {
      if (!live) return;
      memory.current = m;
      m.rememberMapUrl(here());
      // After the event that brought the visitor here has reached every listener: the router
      // renders the map inside its own `popstate` handler, before the memory hears that event.
      window.setTimeout(() => {
        if (!live) return;
        restoring.current = m.putSheetBack({
          url: here(),
          body: sheetBody,
          setStop,
          done: () => {
            restoring.current = false;
          },
        });
      }, 0);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    memory.current?.rememberMapUrl(here());
  }, [view]);
  useEffect(keepPosition, [stop, keepPosition]);
  useEffect(() => {
    const body = sheetBody();
    if (!body) return;
    let timer = 0;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(keepPosition, 150);
    };
    body.addEventListener('scroll', onScroll, { passive: true });
    // A card is a link: the position is kept the moment it is pressed, before the page changes.
    body.addEventListener('click', keepPosition, { capture: true });
    return () => {
      window.clearTimeout(timer);
      body.removeEventListener('scroll', onScroll);
      body.removeEventListener('click', keepPosition, { capture: true });
    };
  }, [keepPosition]);

  const actions = useMemo<HomeActions>(
    () => ({ view, metric, selectPlace, nearMe: () => liveTap('start'), locating: liveState === 'locating', openPicker: () => openPicker(null), openFilters: () => setFiltersOpen(true), nearMeFound }),
    [view, metric, selectPlace, liveTap, liveState, openPicker, nearMeFound],
  );

  const filtersOn = activeFilterCount(view.filters);
  const showOpening = opening !== null && pending;

  // The order here is the keyboard and screen-reader order (the CSS places everything): search and
  // near-me first, then filters, then the sheet with the feed — a complete alternative to the map —
  // and only then the map itself and its credits.
  return (
    <HomeContext.Provider value={actions}>
      <div className="dm-shell" data-sheet-stop={stop} data-testid="shell" data-view={view.kind} data-place={view.place?.placeId ?? 'BD'} data-pending={pending || undefined}>
        <OfflineBanner />

        <div className="dm-float-top">
          <button
            ref={searchPill}
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={searchOpen}
            data-testid="search-pill"
            className="pressable flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface pr-4 pl-2 text-left text-body text-muted shadow-float hover:bg-surface-2"
          >
            <Mark className="size-8" />
            <span className="min-w-0 flex-1 truncate">{t('search.placeholder')}</span>
            <Search aria-hidden className="size-5 flex-none text-muted" />
          </button>
          <IconButton
            label={liveState === 'off' || liveState === 'locating' ? t('map.action.nearMe') : t(`live.button.${liveState}`)}
            floating
            tone="accent"
            busy={liveState === 'locating'}
            onClick={() => liveTap('tap')}
            data-testid="near-me"
            data-live={liveState}
          >
            {/* Off: an outline arrow; following: filled; turning with you: filled, in a ring (globals.css,
                `[data-live]`: in CSS, because the map route's first-load JavaScript has no bytes to spare). */}
            <Navigation aria-hidden className="size-6" />
          </IconButton>
        </div>

        <div className="dm-float-bottom">
          <IconButton
            label={filtersOn ? t('map.action.layersOn', { n: filtersOn }) : t('map.action.layers')}
            floating
            onClick={() => setFiltersOpen(true)}
            aria-haspopup="dialog"
            data-testid="layers"
            className="relative"
          >
            <Layers aria-hidden className="size-5" />
            {filtersOn > 0 && <span aria-hidden className="absolute top-2 right-2 size-2.5 rounded-full bg-accent ring-2 ring-surface" data-testid="filters-badge" />}
          </IconButton>
        </div>

        {/* The sheet's feed never ends; a keyboard reaches the map past it with this, shown when focused. */}
        {/* In a landmark of its own, as everything on the page is (review round 1, axe "region"). */}
        <nav aria-label={t('map.action.skipToMap')} className="contents">
          <a
            href="#map"
            onClick={(event) => {
              event.preventDefault();
              controller.current?.getMap().getCanvas().focus();
            }}
            className="sr-only z-40 rounded-full bg-fg px-4 py-2.5 text-small font-medium text-bg no-underline focus:not-sr-only focus:absolute focus:top-20 focus:left-3 lg:focus:left-[calc(var(--panel-width)+1rem)]"
            data-testid="skip-map"
          >
            {t('map.action.skipToMap')}
          </a>
        </nav>

        <Sheet
          stop={stop}
          onStopChange={setStop}
          onCoverChange={setCover}
          header={showOpening ? <OpeningHeader name={opening.name} /> : sheetHeader}
          label={t('common.sheet.region')}
        >
          {showOpening ? <FeedSkeleton className="px-4 pt-2" /> : children}
        </Sheet>
        {rail}

        <MapLegend
          legend={view.legend}
          metric={metric}
          tier={tier}
          chosen={Boolean(view.filters.stages?.length)}
          about={view.about}
          onOpen={() => setFiltersOpen(true)}
          className="absolute bottom-[calc(var(--sheet-cover)+1.75rem)] left-[calc(0.75rem+env(safe-area-inset-left,0px))] z-20 transition-[bottom] duration-300 ease-(--ease-settle) lg:bottom-6 lg:left-[calc(var(--panel-width)+1rem)]"
        />

        <MapView
          tiles={tiles}
          fonts={fonts}
          padding={padding}
          onReady={onReady}
          dataVersion={view.version}
          initial={{ filters: { ...view.filters, metric }, selectedPlaceId: view.place?.placeId ?? null, selectedWork: view.work?.recordId ?? null, selectedChip: view.chip }}
        />
        {attribution}

        {liveMounted && (
          <LiveLayer
            controllerRef={ready ? controller : null}
            padding={padding}
            pendingRef={livePending}
            handleRef={live}
            onState={setLiveState}
            selectPlace={selectPlace}
            openPicker={openPicker}
            setNearMeFound={setNearMeFound}
            restoreLastRef={restoreLast}
          />
        )}

        <Panes view={view} setStop={setStop} storyRef={story} selectPlace={selectPlace} network={network} first={nowFirst} onFirstGone={firstGone} signup={signup} />
        {/* After the panes, so it is drawn over their still empty feed pane until Panes drops it. */}
        {firstUp && feedFirst}

        <SearchOverlay
          open={searchOpen}
          onClose={closeSearch}
          onPlaceSelect={(place) => {
            setSearchOpen(false);
            selectPlace({ placeId: place.placeId }, { stop: 'half' });
          }}
        />
        {picker.open && (
          <PlacePicker
            open
            notice={picker.notice}
            onClose={() => setPicker({ open: false, notice: null })}
            onPick={pick}
            onSearch={() => {
              setPicker({ open: false, notice: null });
              setSearchOpen(true);
            }}
          />
        )}
        {filtersOpen && (
          <FilterPanel open onClose={() => setFiltersOpen(false)} filters={view.filters} metric={metric} onMetric={changeMetric} onApply={applyFilters} pending={pending} />
        )}
      </div>
    </HomeContext.Provider>
  );
}

/** The header while a tapped place's page is on its way: its name at once, the rest as a skeleton. */
function OpeningHeader({ name }: { name: string | null }) {
  const { t } = useI18n();
  return (
    <div className="px-4 pb-3" aria-busy="true" data-testid="sheet-opening">
      <div className="mb-4 hidden h-9 lg:block" />
      {name ? <h1 className="text-card font-semibold text-fg">{name}</h1> : <Skeleton className="my-1 h-6 w-48" />}
      <p className="text-small text-muted">{t('map.place.opening')}</p>
    </div>
  );
}
