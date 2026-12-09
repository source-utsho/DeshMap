// SLOT — owner: the AI-text session (dev port 3248). Props are final (docs/ARCHITECTURE.md "Slots").
//
// "What this means" on the work page (docs/SPEC.md §3, §13): a plain title and three short lines —
// what and where, who pays and how much, who does it and by when — written by a machine from the
// published facts (docs/AI.md), labelled as machine-written, with the official wording beside it.
// Shown only when a text exists for the work's facts as they are now; otherwise nothing is shown and
// the visit puts the work in the queue (AiRequestBeacon). A failure here never breaks the page.

import { Banknote, Bot, CalendarClock, ChevronDown, MapPin } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { explanationFor, type Explanation } from '@/lib/ai/explain';
import { formatDate } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { AiRequestBeacon } from './AiRequestBeacon';

export interface AiExplanationProps {
  /** The work's record id (the anchor; any member's id resolves to the same work). */
  recordId: string;
  className?: string;
}

const LINE_ICONS = [MapPin, Banknote, CalendarClock] as const;
const LINE_KEYS = ['ai.line.what', 'ai.line.pay', 'ai.line.when'] as const;

export async function AiExplanation({ recordId, className }: AiExplanationProps) {
  let found: Explanation | null;
  try {
    found = await explanationFor(recordId);
  } catch (err) {
    console.error('ai text not read', err instanceof Error ? err.message : err);
    return null;
  }
  if (!found) return null;
  if (!found.text) return <AiRequestBeacon recordId={found.recordId} sourceHash={found.sourceHash} />;

  const { lang, t } = await getT();
  const { text, sheet } = found;
  const title = lang === 'bn' ? text.titleBn : text.titleEn;
  const lines = lang === 'bn' ? text.summaryBn : text.summaryEn;
  const original = sheet.what.title;
  const originalLang = sheet.what.title_lang;
  const textLang = lang === 'bn' ? 'bn' : 'en';

  return (
    <section
      aria-labelledby="ai-h"
      className={cn('scroll-mt-20', className)}
      data-testid="ai-explanation"
      data-source-hash={text.sourceHash}
      data-origin={text.origin}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="ai-h" className="text-title font-semibold text-fg">
          {t('ai.heading')}
        </h2>
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-caption font-medium text-muted"
          title={t('ai.label')}
          data-testid="ai-machine-label"
        >
          <Bot aria-hidden className="size-3.5 flex-none" />
          {t('ai.chip')}
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-card border border-line bg-surface">
        <div className="grid sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="px-4 pt-4 pb-3 sm:pb-4" lang={textLang}>
            <p className="text-card font-semibold text-balance text-fg" data-testid="ai-title">
              {title}
            </p>
            <ul className="mt-3 flex flex-col gap-3" data-testid="ai-lines">
              {lines.map((line, i) => {
                const Icon = LINE_ICONS[i] ?? MapPin;
                return (
                  <li key={i} className="flex gap-3 text-body text-fg">
                    <Icon aria-hidden className="mt-1 size-[1.125rem] flex-none text-accent" />
                    <span className="min-w-0 text-pretty">
                      <span className="sr-only">{t(LINE_KEYS[i] ?? 'ai.line.what')}: </span>
                      {line}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {original && (
            <aside
              className="border-t border-line bg-surface-2 px-4 py-3 sm:border-t-0 sm:border-l sm:py-4"
              aria-label={t('ai.original.heading')}
              data-testid="ai-original"
            >
              <p className="text-caption font-medium text-muted">
                {t('ai.original.heading')}
                {originalLang !== lang && <span> · {t(originalLang === 'en' ? 'ai.original.inEnglish' : 'ai.original.inBangla')}</span>}
              </p>
              <p className="mt-1 text-small break-words text-fg" lang={originalLang}>
                {original}
              </p>
            </aside>
          )}
        </div>

        <details className="group border-t border-line px-4 py-2">
          <summary className="tap -mx-1 inline-flex min-h-11 cursor-pointer list-none items-center gap-1 px-1 text-small font-medium text-accent [&::-webkit-details-marker]:hidden">
            {t('ai.how.summary')}
            <ChevronDown aria-hidden className="size-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <div className="flex flex-col gap-2 pb-2 text-small text-muted">
            <p>{t('ai.how.body')}</p>
            <p>
              <a href="#records" className="font-medium">
                {t('ai.how.records')}
              </a>
            </p>
            <p className="text-caption" data-testid="ai-written">
              {t('ai.how.written', { date: formatDate(text.createdAt, lang) })} · {t('ai.how.model')}{' '}
              <span className="whitespace-nowrap">{text.model}</span>
            </p>
          </div>
        </details>
      </div>
    </section>
  );
}
