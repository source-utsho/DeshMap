// Words for the values of this feature, shared by its server and client components.

import type { Translator } from '@/lib/i18n/core';
import { REJECT_REASONS, type RejectReason } from '@/lib/contrib/rules';

/** A moderator's reason: one of the common ones in the reader's language, else the text as typed. */
export function reasonText(reason: string | null, t: Translator): string | null {
  if (!reason) return null;
  return (REJECT_REASONS as readonly string[]).includes(reason) ? t(`contrib.reason.${reason as RejectReason}`) : reason;
}
