'use client';

import Link from 'next/link';
import { useI18n } from '@/components/providers/I18nProvider';

/**
 * Credit for the basemap, as the licences ask: OpenStreetMap's data (ODbL), Protomaps' tiles — and for
 * what DeshMap draws on it (place outlines from OCHA's COD-AB, CC BY-IGO, and geoBoundaries, CC BY 3.0
 * IGO; LGED's road lines), which the open data page's sources list explains. Quiet, but on every map
 * that draws the basemap. On the home map it never sits under the sheet (the CSS keeps it just above
 * the sheet's edge); `inset` is for a map in a box, such as the pin picker.
 */
export function MapAttribution({ inset = false }: { inset?: boolean }) {
  const { lang, t } = useI18n();
  return (
    // A footer (a landmark): every part of the page is inside one (review round 1, axe "region").
    <footer className={inset ? 'dm-attribution dm-attribution-inset' : 'dm-attribution'} lang="en" data-testid="map-attribution">
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
        {t('map.attribution.osm')}
      </a>
      {' · '}
      <a href="https://protomaps.com" target="_blank" rel="noopener noreferrer">
        {t('map.attribution.protomaps')}
      </a>
      {' · '}
      <Link href="/data#licences" lang={lang} title={t('map.attribution.boundariesTitle')}>
        {t('map.attribution.boundaries')}
      </Link>
    </footer>
  );
}
