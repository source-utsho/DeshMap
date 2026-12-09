'use client';

import { useI18n } from '@/components/providers/I18nProvider';

/**
 * Credit for the basemap, as the licences ask: OpenStreetMap's data, Protomaps' tiles. Quiet, but
 * always on the map and never under the sheet (the CSS keeps it just above the sheet's edge).
 */
export function MapAttribution() {
  const { t } = useI18n();
  return (
    <p className="dm-attribution" lang="en" data-testid="map-attribution">
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
        {t('map.attribution.osm')}
      </a>
      {' · '}
      <a href="https://protomaps.com" target="_blank" rel="noopener noreferrer">
        {t('map.attribution.protomaps')}
      </a>
    </p>
  );
}
