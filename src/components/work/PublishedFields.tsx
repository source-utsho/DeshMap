// "Everything published" (docs/SPEC.md §3): the fields of a work's records, grouped as people ask —
// who is buying, the money, the tender's terms, the firm, the place as written. Each value names
// the record it was read from. Grouping and choice of record: ./fields.ts. Server component.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { formatDate, formatDateTime, formatNumber, formatTaka, formatTakaExact, formatFiscalYear } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { firmPath, officePath } from '@/lib/ids';
import type { Field, FieldGroup, FieldValue } from './fields';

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
    case 'date':
      return <span className="num">{formatDate(v.date, lang)}</span>;
    case 'datetime':
      return <span className="num">{formatDateTime(v.date, lang)}</span>;
    case 'phone':
      return (
        <a href={`tel:${v.text.replace(/[^\d+]/g, '')}`} className="num">
          {v.text}
        </a>
      );
    case 'email':
      return (
        <a href={`mailto:${v.text}`} className="break-all">
          {v.text}
        </a>
      );
    case 'office':
      return (
        <Link href={officePath(v.officeId)} className="break-words">
          {v.name}
        </Link>
      );
    case 'firm':
      return (
        <Link href={firmPath(v.firmId)} className="font-medium break-words">
          {v.name}
        </Link>
      );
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
          {v.code && <span className={cn('text-muted', v.name && 'block text-caption')}>{t('work.project.code', { code: v.code })}</span>}
        </>
      );
    case 'lots':
      return (
        <ol className="flex flex-col gap-2">
          {v.lots.map((lot, i) => (
            <li key={`${lot.no}-${i}`} className="rounded-lg bg-surface-2 px-3 py-2">
              <span className="font-medium">{t('work.lot.title', { no: lot.no ?? String(i + 1) })}</span>
              {lot.description && (
                <>
                  {': '}
                  <AsPublished text={lot.description} />
                </>
              )}
              <span className="block text-caption text-muted">
                {[
                  lot.quantity !== null ? t('work.lot.quantity', { quantity: formatNumber(lot.quantity, lang, { maxDecimals: 2 }), unit: lot.unit ?? '' }).trim() : null,
                  lot.estimateTaka ? t('work.lot.estimate', { amount: formatTaka(lot.estimateTaka, lang) }) : null,
                  lot.securityTaka ? t('work.lot.security', { amount: formatTaka(lot.securityTaka, lang) }) : null,
                  lot.location ? t('work.lot.location', { location: lot.location }) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ol>
      );
  }
}

function SourceId({ id, t }: { id: string; t: Translator }) {
  return (
    <a href={`#record-${id}`} className="ml-1.5 inline-block font-mono text-[0.75rem] leading-5 text-muted no-underline hover:text-accent hover:underline" title={t('work.fields.from', { id })}>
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
        // When every fact of a group comes from one record, it is named once, beside the heading.
        const sources = new Set(group.fields.map((f) => f.recordId));
        const single = sources.size === 1 ? [...sources][0] : null;
        return (
          <section key={group.key} aria-labelledby={`fields-${group.key}`} className="rounded-card border border-line bg-surface px-4 pt-3 pb-1.5" data-group={group.key}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 id={`fields-${group.key}`} className="text-body font-semibold text-fg">
                {t(`work.group.${group.key}`)}
              </h3>
              {single && <SourceId id={single} t={t} />}
            </div>
            <dl className="mt-1 divide-y divide-line">
              {group.fields.map((field) => (
                <FieldRow key={field.key} field={field} lang={lang} t={t} showSource={sources.size > 1} />
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
