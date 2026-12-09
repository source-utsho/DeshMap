import { ChevronRight, Megaphone } from 'lucide-react';
import { Money } from '@/components/ui/Money';
import { StatBlock } from '@/components/ui/StatBlock';
import type { PlaceSummary } from '@/lib/data';
import { stageVar } from '@/lib/design/tokens';
import { formatCount, formatFiscalYear } from '@/lib/format';
import { getT } from '@/lib/i18n/server';

/**
 * The four numbers a place is summed up by — works and value this fiscal year and in all — and,
 * because a tender open now is the one thing someone can still act on, how many are open, with
 * the way to them.
 */
export async function PlaceKeyNumbers({ summary }: { summary: PlaceSummary }) {
  const { lang, t } = await getT();
  return (
    <div className="flex flex-col gap-4" data-testid="place-key-numbers">
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-card border border-line bg-surface p-4 sm:grid-cols-4">
        <StatBlock
          label={t('place.stats.worksFy')}
          value={formatCount(summary.nWorksFy, lang)}
          note={summary.fiscalYear ? t('place.stats.fySoFar', { year: formatFiscalYear(summary.fiscalYear, lang) }) : undefined}
        />
        <StatBlock label={t('place.stats.takaFy')} value={<Money taka={summary.takaFy} lang={lang} />} />
        <StatBlock label={t('place.stats.works')} value={formatCount(summary.nWorks, lang)} note={t('place.stats.allYears')} />
        <StatBlock label={t('place.stats.taka')} value={<Money taka={summary.taka} lang={lang} />} />
      </div>
      {summary.nTenderOpen > 0 ? (
        <a
          href="#feed-tender_open"
          className="pressable flex min-h-12 items-center gap-3 rounded-card border border-line bg-surface px-4 py-2.5 text-fg no-underline hover:bg-surface-2"
          data-testid="open-tenders-link"
        >
          <Megaphone aria-hidden className="size-5 flex-none" style={{ color: stageVar('tender_open') }} strokeWidth={2.25} />
          <span className="flex-1 text-body font-medium">{t('place.stats.openNow', { n: summary.nTenderOpen })}</span>
          <span className="flex items-center gap-1 text-small font-medium text-accent">
            {t('place.stats.seeOpen')}
            <ChevronRight aria-hidden className="size-4" />
          </span>
        </a>
      ) : (
        <p className="flex items-center gap-3 px-1 text-small text-muted">
          <Megaphone aria-hidden className="size-4 flex-none" />
          {t('place.stats.openNone')}
        </p>
      )}
    </div>
  );
}

export interface JumpLink {
  id: string;
  label: string;
}

/** "On this page": a row of chips to the parts of a long page, the list of works first. */
export async function JumpNav({ links }: { links: JumpLink[] }) {
  const { t } = await getT();
  return (
    <nav aria-label={t('place.nav.label')} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0" data-testid="jump-nav">
      <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
        {links.map((l) => (
          <li key={l.id}>
            <a href={`#${l.id}`} className="pressable inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-3.5 text-small font-medium whitespace-nowrap text-fg no-underline hover:bg-surface-2">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
