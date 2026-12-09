// Open Graph and Twitter tags for a page that has a share card (docs/SPEC.md §10). Any page's
// generateMetadata can spread this in:
//
//   return { ...shareMetadata({ kind: 'place', id: place.placeId, title, description, path: placePath(place), lang }) };
//
// Image URLs are relative: the root layout sets metadataBase from DESHMAP_ORIGIN, which production
// must set so crawlers (WhatsApp, Facebook) get absolute URLs. Isomorphic, no data access.

import type { Metadata } from 'next';
import type { Lang } from '@/lib/i18n';

export type CardKind = 'work' | 'place' | 'firm' | 'office';
export const CARD_KINDS: readonly CardKind[] = ['work', 'place', 'firm', 'office'];
export const CARD_SIZE = { width: 1200, height: 630 } as const;

export function isCardKind(value: unknown): value is CardKind {
  return typeof value === 'string' && (CARD_KINDS as readonly string[]).includes(value);
}

/** The share card of a work, place, firm or office. Bangla unless asked for English. */
export function cardPath(kind: CardKind, id: string, lang: Lang = 'bn'): string {
  return `/api/card/${kind}/${encodeURIComponent(id)}${lang === 'en' ? '?lang=en' : ''}`;
}

export interface ShareMetadataInput {
  kind: CardKind;
  id: string;
  title: string;
  description: string;
  /** The page's own path, e.g. /w/C-520801: canonical and og:url. */
  path: string;
  lang: Lang;
  siteName: string;
}

export function shareMetadata({ kind, id, title, description, path, lang, siteName }: ShareMetadataInput): Metadata {
  const image = { url: cardPath(kind, id, lang), width: CARD_SIZE.width, height: CARD_SIZE.height, alt: title, type: 'image/png' };
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: kind === 'work' ? 'article' : 'website',
      title,
      description,
      url: path,
      siteName,
      locale: lang === 'bn' ? 'bn_BD' : 'en_GB',
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}
