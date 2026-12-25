'use client';

import { LocateFixed, ZoomIn } from 'lucide-react';
import type { GeoJSONSourceSpecification, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MapAttribution } from '@/components/map/MapAttribution';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { MIN_PIN_ZOOM, pinInBangladesh } from '@/lib/contrib/rules';
import type { GeoJsonGeometry } from '@/lib/data/types';
import type { BBox, LngLat } from '@/lib/map/config';
import type { MapController } from '@/lib/map/controller';
import type { MapFonts } from '@/lib/map/style';
import { useTheme } from '@/lib/theme/client';

export interface Pin {
  lng: number;
  lat: number;
  /** The closest zoom at which the contributor has looked at the pin where it now is. */
  zoom: number;
}

export interface PinPickerProps {
  tiles: string;
  fonts: MapFonts;
  /** Where to open: the work's most precise place (its box), never a pin on its centre. */
  bbox: BBox | null;
  /** The outline of that place (GeoJSON geometry), drawn dashed: "somewhere in here". */
  outline: string | null;
  /** Points and lines the records already give (P1 / P2), drawn quietly for reference. */
  known: GeoJsonGeometry[];
  /** People's posts are on: nothing else can be sent from here if the map does not open. */
  posts?: boolean;
  value: Pin | null;
  onChange: (pin: Pin | null) => void;
}

type State = 'waiting' | 'ready' | 'error';

/** Close enough to be exact, not so close that the basemap (drawn up to zoom 14) runs out of detail. */
const CLOSE_ZOOM = 16;
const PLACE_SOURCE = 'dm-pin-place';
const KNOWN_SOURCE = 'dm-pin-known';

/** The pin itself: a drop in the accent colour with a white heart. Static markup, no user text. */
const PIN_SVG = `<svg viewBox="0 0 36 46" width="36" height="46" aria-hidden="true" focusable="false">
  <path d="M18 45c-1-4-4-8-8-12.5C6.2 28.4 2 24.3 2 17.8 2 8.9 9.2 2 18 2s16 6.9 16 15.8c0 6.5-4.2 10.6-8 14.7-4 4.5-7 8.5-8 12.5z" fill="currentColor" stroke="#fff" stroke-width="2.5"/>
  <circle cx="18" cy="17.5" r="5.5" fill="#fff"/>
</svg>`;

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#0a6b4f';
}

/**
 * The small map on which a contributor shows where a work is (docs/SPEC.md §8 "Pin the site"):
 * tap to put the pin down, drag it (or use the arrow keys) to the spot, or start from the phone's
 * own location. The pin counts as exact only once it has been looked at from zoom 15 or closer;
 * until then the page says to come closer. The map is the same engine as the home map, loaded
 * after first paint; the coordinates leave the phone only when the pin is sent.
 */
export function PinPicker({ tiles, fonts: { bn: fontBn, latin: fontLatin }, bbox, outline, known, posts, value, onChange }: PinPickerProps) {
  const { lang, t } = useI18n();
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const controller = useRef<MapController | null>(null);
  const marker = useRef<Marker | null>(null);
  const [state, setState] = useState<State>('waiting');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(false);
  // The newest props, for the one-off start below and the map's own event handlers.
  const latest = useRef({ value, onChange, lang, theme, label: '', markerLabel: '' });
  useEffect(() => {
    latest.current = { value, onChange, lang, theme, label: t('contrib.pin.mapLabel'), markerLabel: t('contrib.pin.marker') };
  });

  /** Puts the pin at a point and reports it, with the zoom it is being looked at from. */
  const place = useCallback((map: MapLibreMap, at: LngLat, zoomOverride?: number) => {
    if (!pinInBangladesh(at)) return;
    marker.current?.setLngLat(at);
    if (marker.current && !marker.current.getElement().isConnected) marker.current.addTo(map);
    latest.current.onChange({ lng: at[0], lat: at[1], zoom: zoomOverride ?? map.getZoom() });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let idle = 0;

    const start = async () => {
      if (cancelled || !container.current) return;
      try {
        const [{ createMapController }, maplibre] = await Promise.all([import('@/components/map/engine'), import('maplibre-gl')]);
        if (cancelled || !container.current) return;
        const now = latest.current;
        const created = await createMapController({
          container: container.current,
          lang: now.lang,
          theme: now.theme,
          tiles,
          fonts: { bn: fontBn, latin: fontLatin },
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
          label: now.label,
          // Only the basemap, this work's place and its known pins: other works' pins would be
          // mistaken for this one.
          dataLayers: false,
        });
        if (cancelled) {
          created.destroy();
          return;
        }
        controller.current = created;
        (window as unknown as { __deshmap?: MapController }).__deshmap = created;
        const map = created.getMap();

        // The place the records name, shaded with a dashed edge; and what the records already pin.
        created.onStyle((m) => {
          const accent = cssVar('--accent');
          const muted = cssVar('--muted');
          if (outline && !m.getSource(PLACE_SOURCE)) {
            m.addSource(PLACE_SOURCE, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: JSON.parse(outline) } } as GeoJSONSourceSpecification);
            m.addLayer({ id: 'dm-pin-place-fill', type: 'fill', source: PLACE_SOURCE, paint: { 'fill-color': accent, 'fill-opacity': 0.07 } });
            m.addLayer({ id: 'dm-pin-place-line', type: 'line', source: PLACE_SOURCE, paint: { 'line-color': accent, 'line-width': 1.5, 'line-dasharray': [2, 2] } });
          }
          if (known.length && !m.getSource(KNOWN_SOURCE)) {
            m.addSource(KNOWN_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: known.map((g) => ({ type: 'Feature', properties: {}, geometry: g })) } } as GeoJSONSourceSpecification);
            m.addLayer({ id: 'dm-pin-known-line', type: 'line', source: KNOWN_SOURCE, filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': muted, 'line-width': 3, 'line-opacity': 0.7 } });
            m.addLayer({ id: 'dm-pin-known-point', type: 'circle', source: KNOWN_SOURCE, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': muted, 'circle-radius': 5, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
          }
        });

        const el = document.createElement('div');
        el.innerHTML = PIN_SVG;
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', latest.current.markerLabel);
        el.dataset.testid = 'pin-marker';
        Object.assign(el.style, { position: 'absolute', top: '0', left: '0', willChange: 'transform', color: 'var(--accent)', cursor: 'grab', filter: 'drop-shadow(0 2px 3px rgb(0 0 0 / 0.35))' });
        const pin = new maplibre.Marker({ element: el, draggable: true, anchor: 'bottom' });
        marker.current = pin;
        pin.on('dragend', () => {
          const p = pin.getLngLat();
          place(map, [p.lng, p.lat]);
        });
        // Arrow keys move the pin by a few pixels (Shift: further), so the map works without a pointer.
        el.addEventListener('keydown', (e) => {
          const step = e.shiftKey ? 40 : 8;
          const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
          if (!d) return;
          e.preventDefault();
          e.stopPropagation();
          const p = map.project(pin.getLngLat());
          const next = map.unproject([p.x + d[0], p.y + d[1]]);
          place(map, [next.lng, next.lat]);
        });

        map.on('click', (e) => place(map, [e.lngLat.lng, e.lngLat.lat]));
        // Looking at the pin from closer counts: the zoom it has been checked at only goes up.
        map.on('moveend', () => {
          const v = latest.current.value;
          if (!v) return;
          if (map.getBounds().contains([v.lng, v.lat]) && map.getZoom() > v.zoom) latest.current.onChange({ ...v, zoom: map.getZoom() });
        });

        if (latest.current.value) {
          pin.setLngLat([latest.current.value.lng, latest.current.value.lat]).addTo(map);
          map.jumpTo({ center: [latest.current.value.lng, latest.current.value.lat], zoom: Math.max(latest.current.value.zoom, MIN_PIN_ZOOM) });
        } else if (bbox) {
          map.fitBounds(
            [
              [bbox[0], bbox[1]],
              [bbox[2], bbox[3]],
            ],
            { padding: 24, duration: 0, maxZoom: 16 },
          );
        }
        setState('ready');
      } catch (error) {
        if (cancelled) return;
        console.warn('[pin map] could not start', error);
        setState('error');
      }
    };

    const frame = requestAnimationFrame(() => {
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(start, { timeout: 800 });
      else idle = setTimeout(start, 30) as unknown as number;
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if ('cancelIdleCallback' in window) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      marker.current?.remove();
      marker.current = null;
      controller.current?.destroy();
      controller.current = null;
    };
    // The map starts once; strings only, as in MapView (a new object each render would rebuild it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles, fontBn, fontLatin]);

  useEffect(() => {
    controller.current?.setTheme(theme);
  }, [theme]);
  useEffect(() => {
    controller.current?.setLang(lang);
  }, [lang]);

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) return setLocationError(true);
    setLocating(true);
    setLocationError(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const map = controller.current?.getMap();
        const at: LngLat = [pos.coords.longitude, pos.coords.latitude];
        if (!map || !pinInBangladesh(at)) return setLocationError(true);
        map.jumpTo({ center: at, zoom: CLOSE_ZOOM });
        place(map, at, CLOSE_ZOOM);
      },
      () => {
        setLocating(false);
        setLocationError(true);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  };

  const zoomToPin = () => {
    const map = controller.current?.getMap();
    if (!map || !value) return;
    map.easeTo({ center: [value.lng, value.lat], zoom: CLOSE_ZOOM, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500 });
  };

  const exact = value !== null && value.zoom >= MIN_PIN_ZOOM;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative h-[19rem] overflow-hidden rounded-card border border-line sm:h-[26rem]" data-testid="pin-map" data-state={state}>
        <div className="dm-map" data-state={state}>
          <div ref={container} className="dm-map-canvas" />
        </div>
        {state === 'ready' && <MapAttribution lang={lang} t={t} inset />}
        {state === 'waiting' && (
          <p role="status" className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-small text-muted">
            {t('contrib.pin.mapLoading')}
          </p>
        )}
        {state === 'error' && (
          <p role="alert" className="absolute inset-x-4 top-1/3 rounded-card border border-line bg-surface p-4 text-center text-small text-muted">
            {t(posts ? 'contrib.pin.mapError.posts' : 'contrib.pin.mapError')}
          </p>
        )}
        {state === 'ready' && (
          <Button variant="outline" onClick={useMyLocation} busy={locating} icon={<LocateFixed aria-hidden className="size-5" />} className="absolute top-2 right-2 h-11 px-4 text-small shadow-float" data-testid="pin-locate">
            {t('contrib.pin.useLocation')}
          </Button>
        )}
      </div>

      <div aria-live="polite" className="min-h-[3.25rem]" data-testid="pin-status" data-exact={exact ? 'true' : 'false'}>
        {locationError && <p className="text-small text-muted">{t('contrib.pin.locationDenied')}</p>}
        {!value && !locationError && <p className="text-small text-muted">{t('contrib.pin.none')}</p>}
        {value && !exact && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-muted px-3 py-2">
            <p className="min-w-0 flex-1 text-small text-fg">{t('contrib.pin.zoomIn')}</p>
            <Button variant="soft" className="h-11" onClick={zoomToPin} icon={<ZoomIn aria-hidden className="size-5" />}>
              {t('contrib.pin.zoomInButton')}
            </Button>
          </div>
        )}
        {value && exact && <p className={cn('text-small text-fg')}>{t('contrib.pin.placed')}</p>}
      </div>
      <p className="text-caption text-muted">{t('contrib.pin.locationNote')}</p>
    </div>
  );
}
