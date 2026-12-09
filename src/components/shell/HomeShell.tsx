'use client';

import { Layers, LocateFixed, Search } from 'lucide-react';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { MapAttribution } from '@/components/map/MapAttribution';
import { MapView } from '@/components/map/MapView';
import { SearchOverlay } from '@/components/search/SearchOverlay';
import { useI18n } from '@/components/providers/I18nProvider';
import { IconButton } from '@/components/ui/Button';
import { Mark } from '@/components/ui/Mark';
import { OfflineBanner, useOffline } from '@/components/ui/OfflineBanner';
import { Sheet, type SheetCover, type SheetStop } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { BANGLADESH_BBOX, insideBBox, type LngLat } from '@/lib/map/config';
import type { MapController, MapPadding } from '@/lib/map/controller';
import type { MapFonts } from '@/lib/map/style';

export interface HomeShellProps {
  /** Tile URL template of the basemap. */
  tiles: string;
  fonts: MapFonts;
  /** Always visible at the top of the sheet: the place name and a one-line summary. */
  sheetHeader: ReactNode;
  /** The sheet's content (the feed). */
  children: ReactNode;
}

/** Room the search pill takes at the top of the map, so a place the camera moves to is not under it. */
const TOP_CHROME = 76;
/** The offline notice, one line (src/components/ui/OfflineBanner.tsx): the pill moves down by this much. */
const OFFLINE_NOTICE = 32;

/**
 * The frame of the map route (docs/DESIGN.md "Layout"): full-bleed map, the sheet over it, a search
 * pill and the near-me button on top, the layers button above the sheet. Nothing else floats.
 * From 1024px the sheet is a left panel and the map takes the rest.
 */
export function HomeShell({ tiles, fonts, sheetHeader, children }: HomeShellProps) {
  const { t } = useI18n();
  const toast = useToast();
  const controller = useRef<MapController | null>(null);
  const [stop, setStop] = useState<SheetStop>('peek');
  const [cover, setCover] = useState<SheetCover>({ bottom: 96, left: 0 });
  const [locating, setLocating] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchPill = useRef<HTMLButtonElement>(null);
  // Focus goes back to the pill the overlay was opened from.
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    searchPill.current?.focus();
  }, []);
  const offline = useOffline();

  // On wide screens the map starts where the panel ends, so only the top needs keeping clear.
  const top = TOP_CHROME + (offline ? OFFLINE_NOTICE : 0);
  const padding = useMemo<MapPadding>(() => ({ top, right: 0, bottom: cover.bottom, left: 0 }), [top, cover.bottom]);

  const onReady = useCallback((created: MapController) => {
    controller.current = created;
  }, []);

  const nearMe = useCallback(() => {
    if (!('geolocation' in navigator)) {
      toast(t('map.nearMe.unsupported'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        // The position is used here, in the browser, to move the map. It is not sent anywhere.
        const here: LngLat = [position.coords.longitude, position.coords.latitude];
        if (!insideBBox(here, BANGLADESH_BBOX)) {
          toast(t('map.nearMe.outside'));
          return;
        }
        controller.current?.flyTo(here, 12);
        toast(t('map.nearMe.found'));
      },
      () => {
        setLocating(false);
        toast(t('map.nearMe.denied'));
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  }, [t, toast]);

  // The order here is the keyboard and screen-reader order (the CSS places everything): search and
  // near-me first, then filters, then the sheet with the feed — a complete alternative to the map —
  // and only then the map itself and its credits.
  return (
    <div className="dm-shell" data-sheet-stop={stop} data-testid="shell">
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
          label={t('map.action.nearMe')}
          floating
          tone="accent"
          busy={locating}
          onClick={nearMe}
          data-testid="near-me"
        >
          <LocateFixed aria-hidden className="size-6" />
        </IconButton>
      </div>

      <div className="dm-float-bottom">
        <IconButton label={t('map.action.layers')} floating onClick={() => toast(t('map.layers.soon'))} data-testid="layers">
          <Layers aria-hidden className="size-5" />
        </IconButton>
      </div>

      <Sheet stop={stop} onStopChange={setStop} onCoverChange={setCover} header={sheetHeader} label={t('common.sheet.region')}>
        {children}
      </Sheet>

      <MapView tiles={tiles} fonts={fonts} padding={padding} onReady={onReady} />
      <MapAttribution />

      <SearchOverlay open={searchOpen} onClose={closeSearch} />
    </div>
  );
}
