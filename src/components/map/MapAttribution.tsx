import { t, type Lang } from '@/lib/i18n';

/**
 * Credit for the basemap, as the licences ask: OpenStreetMap's data, Protomaps' tiles. Quiet, but
 * always on the map and never under the sheet (the CSS keeps it just above the sheet's edge).
 */
export function MapAttribution({ lang }: { lang: Lang }) {
  return (
    <p className="dm-attribution" lang="en" data-testid="map-attribution">
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
        {t(lang, 'map.attribution.osm')}
      </a>
      {' · '}
      <a href="https://protomaps.com" target="_blank" rel="noopener noreferrer">
        {t(lang, 'map.attribution.protomaps')}
      </a>
    </p>
  );
}
