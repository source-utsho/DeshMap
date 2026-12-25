// What the shutter waits for, in words (docs/specs/network-3-posts, C10, C11): under the camera of the post
// sheet (PostCamera.tsx) and over the shutter of the camera view (../camera/PostShutter.tsx).

import { formatNumber } from '@/lib/format';
import type { Translator } from '@/lib/i18n';
import type { Lang } from '@/lib/i18n/lang';
import type { PhotoLimits } from '@/lib/posts/types';
import type { TimedPosition, Wait } from './photo-fix';

/** "± 5.4 km". How far off a position may be is never made to look better than it is. */
export function roughly(metres: number, lang: Lang, t: Translator): string {
  if (metres < 1000) return t('compose.camera.m', { n: formatNumber(Math.ceil(metres / 10) * 10, lang) });
  return t('compose.camera.km', { n: formatNumber(Math.ceil(metres / 100) / 10, lang, { maxDecimals: 1 }) });
}

export const sizes = (position: Pick<TimedPosition, 'accuracy'> | null, limits: PhotoLimits, lang: Lang, t: Translator) => ({
  distance: roughly(position?.accuracy ?? 0, lang, t),
  limit: roughly(limits.maxAccuracyM, lang, t),
});

/** Empty when it waits for nothing. */
export function waitLine(wait: Wait | null, position: TimedPosition | null, limits: PhotoLimits, lang: Lang, t: Translator): string {
  switch (wait) {
    case null:
      return '';
    case 'none':
      return t('compose.camera.looking');
    case 'rough':
      return t('compose.camera.wait.rough', sizes(position, limits, lang, t));
    case 'old':
      return t('compose.camera.wait.old', { n: limits.maxAgeSec });
    case 'outside':
      return t('compose.camera.wait.outside');
  }
}
