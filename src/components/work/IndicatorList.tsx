// SLOT — owner: the work-page session. The props are final. Server component.
//
// The indicators of one work (docs/SPEC.md §7): each with the fact and its numbers, the rule under
// "how this is worked out", the reminder that it is not a finding of wrongdoing, the source record
// and a way to reply or ask for a correction (/corrections). Thresholds and the reading of each
// indicator's numbers: src/lib/indicators.

import { IndicatorNote } from '@/components/ui/IndicatorNote';
import type { WorkIndicator } from '@/lib/data/works';
import { formatDate, formatFiscalYear, formatPercent, formatTaka } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { indicatorFacts, sortIndicators, type IndicatorFacts } from '@/lib/indicators';
import { workPath } from '@/lib/ids';
import { getT } from '@/lib/i18n/server';
import { dhakaToday } from './story';

export interface IndicatorListProps {
  indicators: WorkIndicator[];
  /** record id → its official page, from getWork().records; the source link goes there when known. */
  sourceUrls?: Record<string, string | null>;
  className?: string;
}

/** The one factual sentence with the numbers behind an indicator. */
export function factSentence(facts: IndicatorFacts, t: Translator, lang: Lang): string {
  switch (facts.code) {
    case 'single_bidder':
      return facts.documentsSold !== null && facts.documentsSold > facts.bidsReceived
        ? t('work.indicator.single_bidder.sold', { n: facts.bidsReceived, sold: facts.documentsSold })
        : t('work.indicator.single_bidder', { n: facts.bidsReceived });
    case 'overdue':
      return t('work.indicator.overdue', { due: formatDate(facts.due, lang), n: facts.daysPast });
    case 'far_from_estimate': {
      const values = { contract: formatTaka(facts.contractTaka, lang), estimate: formatTaka(facts.estimateTaka, lang), share: formatPercent(Math.abs(facts.difference), lang) };
      return facts.difference >= 0 ? t('work.indicator.far_from_estimate.more', values) : t('work.indicator.far_from_estimate.less', values);
    }
    case 'dominant_firm':
      return t('work.indicator.dominant_firm', { year: formatFiscalYear(facts.fiscalYear, lang), n: facts.officeContracts, share: formatPercent(facts.firmShare, lang) });
  }
}

/** The one factual sentence for an indicator as `pub.indicator` stores it, or null when its numbers are incomplete. */
export function indicatorFact(indicator: WorkIndicator, t: Translator, lang: Lang, today: string = dhakaToday()): string | null {
  const facts = indicatorFacts(indicator.code, indicator.detail, today);
  return facts ? factSentence(facts, t, lang) : null;
}

/** Where a reply or a correction about this indicator goes. */
export function correctionPath(recordId: string | null, code?: string): string {
  const params = new URLSearchParams();
  if (recordId) params.set('record', recordId);
  if (code) params.set('indicator', code);
  const q = params.toString();
  return `/corrections${q ? `?${q}` : ''}`;
}

export async function IndicatorList({ indicators, sourceUrls = {}, className }: IndicatorListProps) {
  if (indicators.length === 0) return null;
  const { lang, t } = await getT();
  const today = dhakaToday();
  return (
    <section aria-labelledby="indicators-h" className={className} data-testid="indicator-list">
      <h2 id="indicators-h" className="text-title font-semibold text-fg">
        {t('work.indicators.heading')}
      </h2>
      <p className="mt-1 text-small text-muted">{t('work.indicators.intro')}</p>
      <div className="mt-3 flex flex-col gap-3">
        {sortIndicators(indicators).map((indicator) => {
          const fact = indicatorFact(indicator, t, lang, today);
          const url = indicator.recordId ? (sourceUrls[indicator.recordId] ?? null) : null;
          const source = (
            // (each 44 px to the finger, stacked without a gap: DESIGN "Layout", review round 6)
            <span className="flex flex-col items-start">
              {indicator.recordId && (
                <a href={url ?? `${workPath(indicator.recordId)}#records`} className="inline-flex min-h-11 items-center font-medium" {...(url ? { rel: 'noopener noreferrer', target: '_blank' } : {})}>
                  {url ? `${t('common.action.viewSource')} (${indicator.recordId})` : t('work.indicator.source', { id: indicator.recordId })}
                </a>
              )}
              <a href={correctionPath(indicator.recordId, indicator.code)} className="inline-flex min-h-11 items-center font-medium" data-testid="indicator-reply">
                {t('work.indicators.reply')} →
              </a>
            </span>
          );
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
