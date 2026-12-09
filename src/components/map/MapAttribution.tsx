'use client';

import Link from 'next/link';
import { useI18n } from '@/components/providers/I18nProvider';

/**
 * Credit for the basemap, as the licences ask: OpenStreetMap's data, Protomaps' tiles — and for the
 * place outlines DeshMap draws (OCHA's COD-AB, CC BY-IGO; geoBoundaries, CC BY 4.0), which the open
 * data page explains. Quiet, but always on the map and never under the sheet (the CSS keeps it just
 * above the sheet's edge).
 */
export function MapAttribution() {
  const { lang, t } = useI18n();
  return (
    // A footer (a landmark): every part of the page is inside one (review round 1, axe "region").
    <footer className="dm-attribution" lang="en" data-testid="map-attribution" data-map-overlay>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
        {t('map.attribution.osm')}
      </a>
      {' · '}
      <a href="https://protomaps.com" target="_blank" rel="noopener noreferrer">
        {t('map.attribution.protomaps')}
      </a>
      {' · '}
      <Link href="/data" lang={lang} title={t('map.attribution.boundariesTitle')}>
        {t('map.attribution.boundaries')}
      </Link>
    </footer>
  );
}
