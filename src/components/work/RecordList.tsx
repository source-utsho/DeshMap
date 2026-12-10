// The official records a work is made of, each with its own page on the source site, when DeshMap
// last checked it, and — one tap away — every field it published, as published (docs/SPEC.md §3:
// "everything published"; docs/DATA.md §2: all of it may be shown). Server component.

import { ExternalLink } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import type { WorkRecord } from '@/lib/data/works';
import { formatDateTime } from '@/lib/format';
import { recordKindLabel, type Lang, type Translator } from '@/lib/i18n';
import { recordFieldLabel } from '@/lib/i18n/record-fields';
import { humanizeKey } from './fields';
import { AsPublished } from './PublishedFields';

/** The columns of `pub.record` worth listing (ids and the detail blob are shown on their own). */
const COLUMNS: [keyof WorkRecord, string][] = [
  ['titleEn', 'title'],
  ['titleBn', 'title_bn'],
  ['description', 'description'],
  ['ministry', 'ministry'],
  ['organization', 'organization'],
  ['officeName', 'office'],
  ['procurementNature', 'procurement_nature'],
  ['procurementMethod', 'procurement_method'],
  ['fundingSource', 'funding_source'],
  ['developmentPartner', 'development_partner'],
  ['projectCode', 'project_code'],
  ['projectName', 'project_name'],
  ['packageNo', 'package_no'],
  ['tenderId', 'tender_id'],
  ['valueTaka', 'value_taka'],
  ['valueKind', 'value_kind'],
  ['fiscalYear', 'fiscal_year'],
  ['publishedAt', 'published_at'],
  ['closesAt', 'closes_at'],
  ['opensAt', 'opens_at'],
  ['signedAt', 'signed_at'],
  ['plannedStart', 'planned_start'],
  ['plannedCompletion', 'planned_completion'],
  ['actualEnd', 'actual_end'],
  ['status', 'status'],
  ['nBids', 'bids_received'],
  ['officialName', 'official_name'],
  ['officialDesignation', 'official_designation'],
  ['officialPhone', 'official_phone'],
  ['officialEmail', 'official_email'],
  ['officeAddress', 'office_address'],
];

function scalar(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') return v.trim() === '' ? null : v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return null;
}

/**
 * A field's name in the reader's language; a key DeshMap has no name for keeps its words in
 * English, marked as such (review round 3: column names in English on Bangla pages).
 */
function FieldName({ k, lang }: { k: string; lang: Lang }) {
  const label = recordFieldLabel(k, lang);
  return label ? <>{label}</> : <span lang="en">{humanizeKey(k)}</span>;
}

/** A nested value (a lot, the eCMS line, a list of lots) as indented key: value lines. */
function Nested({ value, lang, depth = 0 }: { value: unknown; lang: Lang; depth?: number }): ReactNode {
  const s = scalar(value);
  if (s !== null) return <AsPublished text={s} />;
  if (Array.isArray(value)) {
    return (
      <span className="flex flex-col gap-1">
        {value.map((item, i) => (
          <span key={i} className="block border-l-2 border-line pl-2">
            <Nested value={item} lang={lang} depth={depth + 1} />
          </span>
        ))}
      </span>
    );
  }
  if (value && typeof value === 'object' && depth < 3) {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== null && v !== '');
    return (
      <span className="flex flex-col">
        {entries.map(([k, v]) => (
          <span key={k} className="block">
            <span className="text-muted">
              <FieldName k={k} lang={lang} />:{' '}
            </span>
            <Nested value={v} lang={lang} depth={depth + 1} />
          </span>
        ))}
      </span>
    );
  }
  return null;
}

const present = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);

function AllFields({ record, lang }: { record: WorkRecord; lang: Lang }) {
  const columns = COLUMNS.map(([key, name]) => [name, record[key]] as [string, unknown]).filter(([, v]) => present(v));
  const shown = new Map(columns.map(([k, v]) => [k, String(v)]));
  // The detail repeats a few columns (planned_start …); a repeat with the same value is left out.
  const detail = Object.entries(record.detail)
    .filter(([k, v]) => present(v) && shown.get(k) !== String(v).slice(0, shown.get(k)?.length ?? 0))
    .sort(([a], [b]) => a.localeCompare(b));
  const rows = [...columns, ...detail];
  return (
    <dl className="mt-2 grid grid-cols-1 gap-x-4 text-caption sm:grid-cols-[12rem_1fr]" data-testid="record-fields">
      {rows.map(([k, v], i) => (
        <Fragment key={`${i}:${k}`}>
          <dt className="pt-1.5 text-muted sm:pt-1">
            <FieldName k={k} lang={lang} />
          </dt>
          <dd className="min-w-0 border-b border-line pb-1.5 break-words text-fg sm:pt-1">
            <Nested value={v} lang={lang} />
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

export interface RecordListProps {
  records: WorkRecord[];
  /** The id the page was opened with, when it was a member's and not the work's own. */
  requested: string | null;
  lang: Lang;
  t: Translator;
}

export function RecordList({ records, requested, lang, t }: RecordListProps) {
  return (
    <ul className="mt-3 flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
      {records.map((r) => (
        <li key={r.recordId} id={`record-${r.recordId}`} className="scroll-mt-20 px-4 py-3 text-small" data-record={r.recordId} data-kind={r.kind}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="text-fg">
              <span className="font-medium">{recordKindLabel(r.kind, lang)}</span> <span className="font-mono text-caption text-muted">{r.recordId}</span>
            </span>
            {r.sourceUrl ? (
              // (above the title that follows: it covered the link's last 6 px; review round 6)
              <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" className="tap relative z-10 -my-2 inline-flex items-center gap-1">
                {t('common.action.viewSource')}
                <ExternalLink aria-hidden className="size-3.5" />
              </a>
            ) : (
              <span className="text-caption text-muted">{t('work.records.noSource')}</span>
            )}
          </div>
          {(r.titleEn || r.titleBn) && (
            <p className="mt-0.5 text-small text-muted">
              <AsPublished text={(r.titleBn || r.titleEn)!} />
            </p>
          )}
          {r.syncedAt && <p className="mt-0.5 text-caption text-muted">{t('work.records.synced', { when: formatDateTime(r.syncedAt, lang) })}</p>}
          {requested === r.recordId && <p className="mt-0.5 text-caption font-medium text-accent">{t('work.records.requested')}</p>}
          <details className="group mt-1">
            <summary className="tap -mb-2 inline-flex list-none items-center text-caption font-medium text-accent [&::-webkit-details-marker]:hidden">
              {t('work.records.allFields')}
            </summary>
            <AllFields record={r} lang={lang} />
          </details>
        </li>
      ))}
    </ul>
  );
}
