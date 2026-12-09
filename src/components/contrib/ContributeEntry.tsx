// SLOT — owner: the contributions session (dev port 3246). The props are final; replace the body.
// TODO(contrib): show what citizens can add here (pin, photos, report), the visitor's own pending
// items, sign-in state. Server component; this stub links to /contribute/[recordId].

import { Camera } from 'lucide-react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { getT } from '@/lib/i18n/server';

export interface ContributeEntryProps {
  /** The work's record id (any member's id works; app tables store record ids). */
  recordId: string;
  className?: string;
}

export async function ContributeEntry({ recordId, className }: ContributeEntryProps) {
  const { t } = await getT();
  return (
    <div className={className} data-testid="contribute-entry">
      <p className="text-small text-muted">{t('contrib.entry.note')}</p>
      <Link href={`/contribute/${encodeURIComponent(recordId)}`} className={buttonClass('soft', 'mt-2 no-underline')}>
        <Camera aria-hidden className="size-5" />
        {t('contrib.entry.action')}
      </Link>
    </div>
  );
}
