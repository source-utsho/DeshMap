'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import type { MapController, MapFilters, MapPadding } from '@/lib/map/controller';
import type { SelectedChip } from '@/lib/map/home-view';
import type { MapFonts } from '@/lib/map/style';
import { useTheme } from '@/lib/theme/client';

export interface MapViewProps {
  /** Tile URL template of the basemap (from basemapTileUrl() on the server). */
  tiles: string;
  /** The CSS families the page loaded (from src/app/fonts.ts). */
  fonts: MapFonts;
  /** What the sheet and the floating controls cover. */
  padding: MapPadding;
  /** Called once the map is on screen. */
  onReady?: (controller: MapController) => void;
  /** The data version of the page (tile addresses carry it). */
  dataVersion: string;
  /** What the page shows when the map starts: its first tiles are then already the right ones. */
  initial?: { filters?: MapFilters; selectedPlaceId?: string | null; selectedWork?: string | null; selectedChip?: SelectedChip | null };
}

type State = 'waiting' | 'ready' | 'error';

/**
 * The map island. Renders a paper-coloured placeholder on the server and in the first paint, then
 * loads MapLibre and draws over it. If the map cannot start (no WebGL, tiles unreachable) it says
 * so and the rest of the page keeps working: the feed is a complete alternative to the map.
 */
export function MapView({ tiles, fonts: { bn: fontBn, latin: fontLatin }, padding, onReady, dataVersion, initial }: MapViewProps) {
  const { lang, t } = useI18n();
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const controller = useRef<MapController | null>(null);
  const [state, setState] = useState<State>('waiting');

  // The newest props, for the one-off start below: the map starts once, with whatever is current then.
  const latest = useRef({ lang, theme, padding, onReady, label: t('map.label'), dataVersion, initial });
  useEffect(() => {
    latest.current = { lang, theme, padding, onReady, label: t('map.label'), dataVersion, initial };
  });

  useEffect(() => {
    let cancelled = false;
    let idle = 0;

    const start = async () => {
      if (cancelled || !container.current) return;
      try {
        const { createMapController } = await import('./engine');
        if (cancelled || !container.current) return;
        const now = latest.current;
        const created = await createMapController({
          container: container.current,
          lang: now.lang,
          theme: now.theme,
          tiles,
          fonts: { bn: fontBn, latin: fontLatin },
          padding: now.padding,
          label: now.label,
          dataVersion: now.dataVersion,
          filters: now.initial?.filters,
          selectedPlaceId: now.initial?.selectedPlaceId,
          selectedWork: now.initial?.selectedWork,
          selectedChip: now.initial?.selectedChip,
        });
        if (cancelled) {
          created.destroy();
          return;
        }
        controller.current = created;
        // For the browser console and the end-to-end tests; it gives nothing a page script could not already do.
        (window as unknown as { __deshmap?: MapController }).__deshmap = created;
        // Anything that changed while the map was loading.
        created.setTheme(latest.current.theme);
        created.setPadding(latest.current.padding);
        setState('ready');
        latest.current.onReady?.(created);
      } catch (error) {
        if (cancelled) return;
        console.warn('[map] could not start', error);
        setState('error');
      }
    };

    // After the first paint, and when the browser has a moment: the words come first.
    const frame = requestAnimationFrame(() => {
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(start, { timeout: 1200 });
      else idle = setTimeout(start, 50) as unknown as number;
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if ('cancelIdleCallback' in window) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      controller.current?.destroy();
      controller.current = null;
    };
    // Strings only: every server render sends the fonts as a new object, and an object here would
    // tear the map down and rebuild it (camera lost, tiles fetched again) on each soft navigation.
  }, [tiles, fontBn, fontLatin]);

  useEffect(() => {
    controller.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    controller.current?.setLang(lang);
  }, [lang]);

  useEffect(() => {
    controller.current?.setPadding(padding);
  }, [padding]);

  return (
    <div className="dm-map" data-state={state} data-testid="map">
      <div ref={container} className="dm-map-canvas" />
      {state === 'waiting' && (
        <p role="status" className="sr-only">
          {t('map.loading')}
        </p>
      )}
      {state === 'error' && (
        <p role="alert" className="absolute inset-x-6 top-1/3 mx-auto max-w-sm rounded-card border border-line bg-surface p-4 text-center text-small text-muted">
          {t('map.error')}
        </p>
      )}
    </div>
  );
}
