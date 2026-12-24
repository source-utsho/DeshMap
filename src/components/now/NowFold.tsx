'use client';

// More than three events of one kind from one office on one day read as one item (SPEC A10): the
// office, one sentence with the count and the date, and a button that lists the works in place.

import { Building } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import type { NowEventItem, NowFold as NowFoldData, NowFoldItem } from '@/lib/data/now';
import { formatDate } from '@/lib/format';
import { uiWord } from '@/lib/i18n';
import { NowItemCard, NowMark } from './NowItemCard';

type Open = { status: 'closed' } | { status: 'loading' } | { status: 'failed' } | { status: 'open'; items: NowEventItem[] };

export function NowFold({
  fold,
  marked,
  load,
  markOf,
  onOpen,
}: {
  fold: NowFoldItem;
  marked: boolean;
  /** Lists the works of the fold: a place's feed and the followed list ask differently. */
  load: (open: string) => Promise<NowFoldData>;
  markOf: (item: NowEventItem) => boolean;
  onOpen: (recordId: string, queue: string[]) => void;
}) {
  const { t, lang } = useI18n();
  const [state, setState] = useState<Open>({ status: 'closed' });
  const date = formatDate(fold.date, lang);

  const open = () => {
    setState({ status: 'loading' });
    load(fold.open).then(
      (answer) => setState({ status: 'open', items: answer.items }),
      () => setState({ status: 'failed' }),
    );
  };
  const queue = state.status === 'open' ? state.items.map((i) => i.card.recordId) : [];

  return (
    <article className="flex flex-col rounded-card border border-line bg-surface-2 p-4" data-testid="now-fold" data-event={fold.event} data-office-id={fold.officeId} data-marked={marked || undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-small font-semibold text-fg">{t(`now.kind.${fold.event}`)}</span>
        {marked && (
          <span className="ml-auto">
            <NowMark />
          </span>
        )}
      </div>
      <p className="mt-2 flex min-w-0 items-start gap-1.5 text-small text-muted">
        <Building aria-hidden className="mt-[0.1875rem] size-4 flex-none" />
        <span className="sr-only">{uiWord('office', lang)}: </span>
        <span className="clamp-2 min-w-0 break-words">{fold.officeName}</span>
      </p>
      <p className="mt-2 text-body text-fg" data-testid="now-fold-say">
        {t(`now.fold.${fold.event}`, { n: fold.n, date })}
      </p>

      {state.status === 'open' ? (
        <>
          <ul className="mt-3 flex flex-col gap-3">
            {state.items.map((item) => (
              <li key={item.key}>
                <NowItemCard item={item} marked={markOf(item)} onOpen={(rid) => onOpen(rid, queue)} />
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setState({ status: 'closed' })} className={buttonClass('ghost', 'mt-3 self-start')} data-testid="now-fold-close">
            {t('now.fold.close')}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={open}
          disabled={state.status === 'loading'}
          aria-busy={state.status === 'loading' || undefined}
          className={buttonClass('outline', 'mt-3 self-start')}
          data-testid="now-fold-open"
        >
          {state.status === 'failed' ? t('now.retry') : t('now.fold.open', { n: fold.n })}
        </button>
      )}
    </article>
  );
}
