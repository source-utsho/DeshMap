'use client';

// The stored position on the account page (network step 2, SPEC B34; card C11 part c): only
// whether one is kept and when it was last sent, never a coordinate and never a place more exact
// than the area. Its button deletes it (DELETE /api/auth/position), which also turns "Keep my area
// where I am" off on the server, else the next fix would store a new one; then the page reads
// the server again.

import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { formatDateTime } from '@/lib/format';
import { broadcastHereStop } from './here-stop';
import type { Line } from './join-client';
import { useSay } from './parts';
import { positionProblemLine } from './position-client';
import { sayPosition, useOtherPositionSaid } from './position-said';

export function PositionRow({ sentAt: given }: { sentAt: string | null }) {
  const { t, lang } = useI18n();
  const say = useSay();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  // What this page's own controls did since the server last said (C18 item 1): the row changes at
  // once, not after the page's refresh; the server's next word replaces it.
  const [now, setNow] = useState<{ given: string | null; sentAt: string | null } | null>(null);
  const sentAt = now && now.given === given ? now.sentAt : given;
  useOtherPositionSaid('row', (said) => {
    setNow({ given, sentAt: said.state === 'stored' ? new Date(said.at).toISOString() : null });
    // "Deleted" beside a position stored since is stale; so is a problem with an earlier press.
    if (!busy) setLine(null);
    router.refresh();
  });

  const remove = async () => {
    setBusy(true);
    setLine(null);
    // The senders of the other tabs stop first: deleting it turns "keep" off (C15 item 37).
    broadcastHereStop();
    try {
      const r = await fetch('/api/auth/position', { method: 'DELETE', credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
      if (!r) return setLine({ key: 'contrib.position.offline' });
      if (!r.ok) {
        const body = (await r.json().catch(() => null)) as { type?: unknown } | null;
        return setLine(positionProblemLine(typeof body?.type === 'string' ? body.type : String(r.status)));
      }
      // The sender of this tab stops too (on the map's pages it would get "off" at its next send anyway).
      void import('./here-now').then((m) => m.stopHereNow());
      setNow({ given, sentAt: null });
      setLine({ key: 'contrib.me.position.deleted' });
      sayPosition('deleted', 'row');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const deleted = line?.key === 'contrib.me.position.deleted';
  return (
    <div className="flex flex-col gap-3" data-testid="position-row" data-stored={sentAt ? 'true' : 'false'}>
      <p className="text-body text-fg" data-testid="position-state">
        {sentAt ? t('contrib.me.position.stored', { when: formatDateTime(sentAt, lang) }) : t('contrib.me.position.none')}
      </p>
      {/* Said before the tap: deleting it turns "Keep my area where I am" off too (C15 item 38). */}
      <p id="position-lead" className="text-small text-muted" data-testid="position-lead">
        {t('contrib.me.position.lead')}
      </p>
      {sentAt && (
        <div>
          <Button variant="outline" busy={busy} onClick={() => void remove()} icon={<Trash2 aria-hidden className="size-5" />} aria-describedby="position-lead" data-testid="position-delete">
            {t('contrib.me.position.delete')}
          </Button>
        </div>
      )}
      {/* One element per role, both always there (as in WhereIAm and HereToggle, C15 item 41). */}
      <p role="status" data-testid="position-line" className="text-small text-fg empty:hidden">
        {deleted && line ? say(line) : ''}
      </p>
      <p role="alert" data-testid="position-problem" className="text-small text-st-overdue empty:hidden">
        {!deleted && line ? say(line) : ''}
      </p>
    </div>
  );
}
