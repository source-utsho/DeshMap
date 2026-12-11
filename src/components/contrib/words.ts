// Words for the values of this feature, shared by its server and client components.

import type { Translator } from '@/lib/i18n/core';
import { REJECT_REASONS, type RejectReason } from '@/lib/contrib/rules';

/** A moderator's reason: one of the common ones in the reader's language, else the text as typed. */
export function reasonText(reason: string | null, t: Translator): string | null {
  if (!reason) return null;
  return (REJECT_REASONS as readonly string[]).includes(reason) ? t(`contrib.reason.${reason as RejectReason}`) : reason;
}

/** Which site a "Is this the site?" answer is about, in words (src/lib/contrib/confirm.ts placeKey). */
export function siteWords(placeKey: string, t: Translator): string {
  if (placeKey.startsWith('typed:')) return t('contrib.confirm.site.typed');
  if (placeKey.startsWith('citizen:')) return t('contrib.confirm.site.citizen');
  const stretch = /^stretch:([^:]+):(\d+)-(\d+)$/.exec(placeKey);
  if (stretch) return t('contrib.confirm.site.stretch', { code: stretch[1], from: stretch[2], to: stretch[3] });
  const road = /^road:(.+)$/.exec(placeKey);
  if (road) return t('contrib.confirm.site.road', { code: road[1] });
  if (/^[a-z][a-z0-9_]*:/.test(placeKey)) return t('contrib.confirm.site.feature');
  return t('contrib.confirm.site.other');
}
