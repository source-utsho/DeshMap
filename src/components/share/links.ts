// The addresses the share menu uses. Pure and isomorphic.

import type { Lang } from '@/lib/i18n';
import { workPath } from '@/lib/ids';
import type { CardKind } from './metadata';

/** A path of the site as it is shared: without a query, except the language when it is English (a Bangla reader gets Bangla by default). */
export function sharedAddress(origin: string, path: string, lang: Lang): string {
  return `${origin.replace(/\/+$/, '')}${path}${lang === 'en' ? '?lang=en' : ''}`;
}

/** The address to share: a work's own address (whatever member id the page was opened with), else the page's path. */
export function shareUrl(origin: string, pathname: string, kind: CardKind, id: string, lang: Lang): string {
  return sharedAddress(origin, kind === 'work' ? workPath(id) : pathname, lang);
}

/** WhatsApp's own share link: the message is the text and the address. */
export function whatsappUrl(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
}

/** Facebook's sharer: it reads the page's Open Graph tags for the picture and the words. */
export function facebookUrl(url: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}
