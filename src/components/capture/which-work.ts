// "Which work is this photo of?" by where the photo was taken (docs/specs/network-3-posts, C15, C16):
// the plain half of WhichWork.tsx. The post takes any position within the setting; the works near
// and the pin take a good one alone, as the camera view and the pin always did.

import { PIN_HERE_MAX_ACCURACY_METRES, shouldAsk, type Fix } from '@/lib/contrib/confirm';
import { distanceMeters } from '@/lib/contrib/rules';
import type { Lang } from '@/lib/i18n/lang';
import type { PostPage } from '@/lib/posts/types';
import { shapeOf, siteToAsk, type NearSite } from './near';

/** What the questions about a work's site need (GET /api/capture/work). */
export interface WorkSites {
  sites: readonly NearSite[];
  /** Goods or a service: it has no site. */
  purchase: boolean;
}
/** A work that was chosen before the photo was taken. */
export interface ChosenWork extends WorkSites {
  page: PostPage;
}

/** A position that tells one work from the next one: 50 m or better. A rougher one names no work and pins nothing. */
export function closeFix<F extends Fix>(fix: F | null | undefined): F | null {
  return fix && fix.accuracy <= PIN_HERE_MAX_ACCURACY_METRES ? fix : null;
}

/**
 * The photo whose spot "Pin it here" offers: the last one, for "here" is where the phone was last. Where that one
 * is rough, the best of those taken close to it. Never the spot of a photo taken elsewhere, however good it is.
 */
export function photoToPin<P extends { position: Fix }>(photos: readonly P[]): P | null {
  const last = photos.at(-1);
  if (!last || closeFix(last.position)) return last ?? null;
  const { lng, lat } = last.position;
  const beside = photos.filter(({ position }) => closeFix(position) && distanceMeters([position.lng, position.lat], [lng, lat]) <= PIN_HERE_MAX_ACCURACY_METRES);
  return beside.sort((a, b) => a.position.accuracy - b.position.accuracy)[0] ?? last;
}

/**
 * What is asked about the site of the work that was chosen: whether this is it, or where it is ("Pin it here");
 * or nothing. By the photo's own position, whatever its size: today's rule widens for a rough one. With no
 * photo (`null`) nobody is known to stand near a site.
 */
export function aboutSite({ sites, purchase }: WorkSites, at: Fix | null): { key: string } | 'pin' | null {
  const site = siteToAsk(sites, at);
  if (site) return at && shouldAsk(at, shapeOf(site)) ? { key: site.key } : null;
  return purchase ? null : 'pin';
}

/** A work's page, called as its own header calls it. */
export function workPage({ rid, headlineBn, headlineEn, title }: { rid: string; headlineBn: string | null; headlineEn: string | null; title?: string | null }, lang: Lang): PostPage {
  return { kind: 'work', id: rid, name: (lang === 'bn' ? (headlineBn ?? headlineEn) : (headlineEn ?? headlineBn)) ?? title ?? rid };
}
