// SLOT — owner: the work-page session (dev port 3242). The props are final; the body works and may
// be refined (wording, order, the numbers shown). Server component.
//
// The indicators of one work (docs/SPEC.md §7): each with the fact and its numbers, the rule under
// "how this is worked out", the reminder that it is not a finding of wrongdoing, and the source.

import { IndicatorNote } from '@/components/ui/IndicatorNote';
import type { WorkIndicator } from '@/lib/data/works';
import { formatDate, formatFiscalYear, formatPercent, formatTaka } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { workPath } from '@/lib/ids';
import { getT } from '@/lib/i18n/server';

export interface IndicatorListProps {
  indicators: WorkIndicator[];
  /** record id → its official page, from getWork().records; the source link goes there when known. */
  sourceUrls?: Record<string, string | null>;
  className?: string;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** The one factual sentence with the numbers behind an indicator (from `pub.indicator.detail`). */
export function indicatorFact(indicator: WorkIndicator, t: Translator, lang: Lang): string | null {
  const d = indicator.detail;
  switch (indicator.code) {
    case 'single_bidder': {
      const n = num(d.bids_received);
      return n === null ? null : t('work.indicator.single_bidder', { n });
    }
    case 'overdue': {
      const due = str(d.due);
      const n = num(d.days_past);
      return due && n !== null ? t('work.indicator.overdue', { due: formatDate(due, lang), n }) : null;
    }
    case 'far_from_estimate': {
      const contract = num(d.contract_taka);
      const estimate = num(d.estimate_taka);
      const share = num(d.difference_share);
      if (contract === null || estimate === null || share === null) return null;
      const values = { contract: formatTaka(contract, lang), estimate: formatTaka(estimate, lang), share: formatPercent(Math.abs(share), lang) };
      return share >= 0 ? t('work.indicator.far_from_estimate.more', values) : t('work.indicator.far_from_estimate.less', values);
    }
    case 'dominant_firm': {
      const share = num(d.firm_share);
      const n = num(d.office_contracts);
      const year = str(d.fiscal_year);
      return share !== null && n !== null && year ? t('work.indicator.dominant_firm', { year: formatFiscalYear(year, lang), n, share: formatPercent(share, lang) }) : null;
    }
  }
}

export async function IndicatorList({ indicators, sourceUrls = {}, className }: IndicatorListProps) {
  if (indicators.length === 0) return null;
  const { lang, t } = await getT();
  return (
    <section aria-labelledby="indicators-h" className={className} data-testid="indicator-list">
      <h2 id="indicators-h" className="text-title font-semibold text-fg">
        {t('work.indicators.heading')}
      </h2>
      <div className="mt-3 flex flex-col gap-3">
        {indicators.map((indicator) => {
          const fact = indicatorFact(indicator, t, lang);
          const url = indicator.recordId ? (sourceUrls[indicator.recordId] ?? null) : null;
          const source = indicator.recordId ? (
            <a href={url ?? `${workPath(indicator.recordId)}#records`} className="font-medium" {...(url ? { rel: 'noopener noreferrer', target: '_blank' } : {})}>
              {url ? t('common.action.viewSource') : t('work.indicator.source', { id: indicator.recordId })}
            </a>
          ) : undefined;
          return (
            <IndicatorNote key={indicator.code} code={indicator.code} lang={lang} source={source}>
              {fact ?? ''}
            </IndicatorNote>
          );
        })}
      </div>
    </section>
  );
}
