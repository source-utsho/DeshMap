// "Everything published" (docs/SPEC.md §3): the fields of a work's records, grouped as people ask —
// who is buying, the money, the tender's terms, the firm, the place as written. Each value names
// the record it was read from. Grouping and choice of record: ./fields.ts. Server component.

import { Fragment, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { formatDate, formatDateTime, formatFiscalYear, formatNumber, formatTaka, formatTakaExact, toDigits } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { lotNo, lotUnit } from '@/lib/i18n/lot-words';
import { groupSource, type Field, type FieldGroup, type FieldValue } from './fields';

const LATIN_ONLY = /^[^ঀ-৿]*[A-Za-z][^ঀ-৿]*$/;

/** Text as published: marked English when it is, so screen readers and fonts treat it right. */
export function AsPublished({ text, className }: { text: string; className?: string }) {
  return (
    <span lang={LATIN_ONLY.test(text) ? 'en' : undefined} className={cn('break-words', className)}>
      {text}
    </span>
  );
}

function Money({ taka, lang }: { taka: number; lang: Lang }) {
  const rounded = formatTaka(taka, lang);
  const exact = formatTakaExact(taka, lang);
  return (
    <>
      <span className="num font-semibold">{rounded}</span>
      {exact !== rounded && <span className="num text-muted"> ({exact})</span>}
    </>
  );
}

function value(v: FieldValue, lang: Lang, t: Translator): ReactNode {
  switch (v.type) {
    case 'text':
      return <AsPublished text={v.text} />;
    case 'taka':
      return <Money taka={v.taka} lang={lang} />;
    case 'usd':
      return (
        <span className="num font-semibold">
          {v.currency
            ? t('work.money.foreign', { amount: formatNumber(v.usd, lang, { maxDecimals: 2 }), currency: v.currency })
            : t('work.money.usd', { amount: formatNumber(v.usd, lang, { maxDecimals: 2 }) })}
        </span>
      );
    case 'date':
      return <span className="num">{formatDate(v.date, lang)}</span>;
    case 'datetime':
      return <span className="num">{formatDateTime(v.date, lang)}</span>;
    case 'phone':
      return (
        // (44 px to the finger, like every standalone link: DESIGN "Layout"; review round 6)
        <a href={`tel:${v.text.replace(/[^\d+]/g, '')}`} className="num inline-flex min-h-11 items-center">
          {v.text}
        </a>
      );
    case 'email':
      return (
        <a href={`mailto:${v.text}`} className="inline-flex min-h-11 items-center break-all">
          {v.text}
        </a>
      );
    // The firm and the office are linked once, at the top of the page (one tab stop per destination).
    case 'office':
      return <AsPublished text={v.name} />;
    case 'firm':
      return <AsPublished text={v.name} className="font-medium" />;
    case 'method':
      return v.method ? (
        <>
          <span className="font-medium">{t(`work.method.${v.method}`)}</span>
          <span className="text-muted"> — {t(`work.method.${v.method}.hint`)}</span>
          <span className="block text-caption text-muted">
            <AsPublished text={v.raw} />
          </span>
        </>
      ) : (
        <AsPublished text={v.raw} />
      );
    case 'funding': {
      const parts = [...(v.budget ? [t(`work.budget.${v.budget}`)] : []), v.sources.map((s) => t(`work.funding.${s}`)).join(', ')].filter(Boolean);
      return (
        <>
          {parts.join(' · ')}
          <span className="block text-caption text-muted">
            <AsPublished text={v.raw} />
          </span>
        </>
      );
    }
    case 'budget':
      return t(`work.budget.${v.budget}`);
    case 'reach':
      return t(`work.reach.${v.reach}`);
    case 'project':
      return (
        <>
          {v.name && <AsPublished text={v.name} />}
          {v.code && <span className={cn('text-muted', v.name && 'block text-caption')}>{t('work.project.code', { code: toDigits(v.code, lang) })}</span>}
        </>
      );
    case 'lots':
      return (
        <ol className="flex flex-col gap-2">
          {v.lots.map((lot, i) => (
            <li key={`${lot.no}-${i}`} className="rounded-lg bg-surface-2 px-3 py-2">
              <span className="font-medium">
                <LotTitle no={lot.no} index={i} lang={lang} t={t} />
              </span>
              {lot.description && (
                <>
                  {': '}
                  <AsPublished text={lot.description} />
                </>
              )}
              <span className="block text-caption text-muted">
                {[
                  lot.quantity !== null ? <LotQuantity key="q" quantity={lot.quantity} unit={lot.unit} lang={lang} t={t} /> : null,
                  lot.estimateTaka ? t('work.lot.estimate', { amount: formatTaka(lot.estimateTaka, lang) }) : null,
                  lot.securityTaka ? t('work.lot.security', { amount: formatTaka(lot.securityTaka, lang) }) : null,
                  lot.location ? t('work.lot.location', { location: lot.location }) : null,
                ]
                  .filter(Boolean)
                  .map((part, k) => (
                    <Fragment key={k}>
                      {k > 0 && ' · '}
                      {part}
                    </Fragment>
                  ))}
              </span>
            </li>
          ))}
        </ol>
      );
  }
}

/** "লট ১", "একক লট", or the source's own mark ("লট WD-01", marked English). */
function LotTitle({ no, index, lang, t }: { no: string | null; index: number; lang: Lang; t: Translator }) {
  const n = lotNo(no, index);
  if (n.kind === 'single') return <>{t('work.lot.single')}</>;
  if (n.kind === 'number') return <>{t('work.lot.title', { no: toDigits(n.n, lang) })}</>;
  return (
    <>
      {t('work.lot.title', { no: '' }).trim()} <AsPublished text={n.text} />
    </>
  );
}

/** "পরিমাণ ২ জায়গা": a known unit in the reader's words, else as published and marked so. */
function LotQuantity({ quantity, unit, lang, t }: { quantity: number; unit: string | null; lang: Lang; t: Translator }) {
  const u = lotUnit(unit, lang);
  const amount = formatNumber(quantity, lang, { maxDecimals: 2 });
  if (!u) return <>{t('work.lot.quantity', { quantity: amount, unit: '' }).trim()}</>;
  if (!u.asPublished) return <>{t('work.lot.quantity', { quantity: amount, unit: u.text })}</>;
  return (
    <>
      {t('work.lot.quantity', { quantity: amount, unit: '' }).trim()} <AsPublished text={u.text} />
    </>
  );
}

function SourceId({ id, t }: { id: string; t: Translator }) {
  return (
    // 20 px drawn, 44 px to the finger (review round 5); a field row is taller than that
    <a
      href={`#record-${id}`}
      className="relative ml-1.5 inline-block font-mono text-[0.75rem] leading-5 text-muted no-underline after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] hover:text-accent hover:underline"
      title={t('work.fields.from', { id })}
    >
      {id}
    </a>
  );
}

function FieldRow({ field, lang, t, showSource }: { field: Field; lang: Lang; t: Translator; showSource: boolean }) {
  const shown = field.key === 'fiscalYear' && field.value.type === 'text' ? { type: 'text' as const, text: formatFiscalYear(field.value.text, lang) } : field.value;
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[11rem_1fr]" data-field={field.key}>
      <dt className="text-small text-muted">{t(`work.field.${field.key}`)}</dt>
      <dd className="min-w-0 text-small text-fg">
        {value(shown, lang, t)}
        {showSource && field.recordId && <SourceId id={field.recordId} t={t} />}
      </dd>
    </div>
  );
}

export interface PublishedFieldsProps {
  groups: FieldGroup[];
  lang: Lang;
  t: Translator;
  className?: string;
}

export function PublishedFields({ groups, lang, t, className }: PublishedFieldsProps) {
  if (groups.length === 0) return null;
  return (
    <div className={cn('flex flex-col gap-4', className)} data-testid="published-fields">
      {groups.map((group) => {
        // The record most of a group's facts come from is named once, beside the heading; only a fact
        // from another record names its own (review round 1, 9 Dec 2026: the same id after every value).
        const main = groupSource(group.fields);
        return (
          <section key={group.key} aria-labelledby={`fields-${group.key}`} className="rounded-card border border-line bg-surface px-4 pt-3 pb-1.5" data-group={group.key}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 id={`fields-${group.key}`} className="text-body font-semibold text-fg">
                {t(`work.group.${group.key}`)}
              </h3>
              {main && <SourceId id={main} t={t} />}
            </div>
            <dl className="mt-1 divide-y divide-line">
              {group.fields.map((field) => (
                <FieldRow key={field.key} field={field} lang={lang} t={t} showSource={field.recordId !== main} />
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
