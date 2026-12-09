import { ExternalLink, History, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import type { Debarment, FirmDetail } from '@/lib/data';
import { stageVar } from '@/lib/design/tokens';
import { formatDate } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { debarmentStatus, inForce, isFirmMatch, orderEntries } from './debarment';

const REGISTER = 'https://www.eprocure.gov.bd/resources/common/DebarmentRpt.jsp';

function matchLines(e: Debarment, t: Translator): string[] {
  const lines = [e.match === 'name_and_district' ? t('firm.debar.matchDistrict') : t('firm.debar.matchName')];
  if (e.firmsWithThisName === 1) lines.push(t('firm.debar.unique'));
  else if (e.firmsWithThisName && e.firmsWithThisName > 1) lines.push(t('firm.debar.others', { n: e.firmsWithThisName - 1 }));
  return lines;
}

/**
 * Whether a firm of this name is on the e-GP debarment list (docs/SPEC.md §5), said as carefully
 * as the match allows: the list has no account numbers, so a match is by name, graded by whether
 * the district of the address agrees and whether other firms share the name (docs/DATA.md "firm").
 * Calm in every case — bordered, never red-filled — with every entry and the register one tap away.
 */
export function DebarmentStatus({ firm, lang, t, today }: { firm: FirmDetail; lang: Lang; t: Translator; today: string }) {
  const status = debarmentStatus(firm.debarments, today);
  const entries = orderEntries(firm.debarments, today);
  const current = entries.find((e) => inForce(e, today) && (status !== 'debarred' || isFirmMatch(e)));
  const Icon = status === 'none' ? ShieldCheck : status === 'past' ? History : ShieldAlert;
  const headline = { debarred: t('firm.debar.debarred'), name_in_force: t('firm.debar.nameInForce'), past: t('firm.debar.past'), none: t('firm.debar.none') }[status];
  const date = (d: string | null) => (d ? formatDate(d, lang) : '—');

  return (
    <aside
      aria-labelledby="debar-h"
      className={cn('rounded-card border p-4', status === 'debarred' || status === 'name_in_force' ? 'border-line bg-surface' : 'border-dashed border-line')}
      data-testid="debarment"
      data-status={status}
    >
      <h2 id="debar-h" className="sr-only">
        {t('firm.debar.heading')}
      </h2>
      <div className="flex gap-3">
        <Icon
          aria-hidden
          className={cn('mt-0.5 size-5 flex-none', status === 'none' || status === 'past' ? 'text-muted' : undefined)}
          style={status === 'debarred' || status === 'name_in_force' ? { color: stageVar('overdue') } : undefined}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className={cn('text-body text-fg', (status === 'debarred' || status === 'name_in_force') && 'font-semibold')}>{headline}</p>
          {current && (
            <div className="flex flex-col gap-0.5 text-small text-fg">
              <p>{t('firm.debar.period', { from: date(current.from), to: date(current.to) })}</p>
              {current.debarredBy && <p className="text-muted">{t('firm.debar.listedBy', { by: current.debarredBy })}</p>}
              <p className="text-muted">{matchLines(current, t).join(' ')}</p>
            </div>
          )}
          {status !== 'none' && <p className="text-caption text-muted">{t('firm.debar.note')}</p>}
          {entries.length > 0 && (
            <details className="group mt-1">
              <summary className="tap -my-2 inline-flex list-none items-center text-small font-medium text-accent [&::-webkit-details-marker]:hidden">
                {t('firm.debar.entries', { n: entries.length })}
              </summary>
              <ol className="mt-2 flex flex-col gap-3">
                {entries.map((e, i) => (
                  <li key={i} className="flex flex-col gap-1 border-t border-line pt-3 text-small">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={cn('rounded-full px-2 py-0.5 text-caption font-medium', inForce(e, today) ? 'bg-surface-2 text-fg' : 'text-muted')}>
                        {inForce(e, today) ? t('firm.debar.inForce') : t('firm.debar.ended')}
                      </span>
                      <span className="text-fg">{t('firm.debar.period', { from: date(e.from), to: date(e.to) })}</span>
                    </p>
                    <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-small sm:grid-cols-[auto_1fr]">
                      {e.debarredBy && <Row label={t('firm.debar.by')} value={e.debarredBy} />}
                      {e.firmAsListed && <Row label={t('firm.debar.listedAs')} value={e.firmAsListed} />}
                      {e.addressAsListed && <Row label={t('firm.debar.listedAddress')} value={e.addressAsListed} />}
                      {e.reason && <Row label={t('firm.debar.reason')} value={<span lang="en">{e.reason}</span>} />}
                    </dl>
                    <p className="text-caption text-muted">{matchLines(e, t).join(' ')}</p>
                  </li>
                ))}
              </ol>
            </details>
          )}
          <p>
            <a href={firm.debarments[0]?.sourceUrl ?? REGISTER} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-small font-medium">
              {t('firm.debar.source')}
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          </p>
        </div>
      </div>
    </aside>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-fg">{value}</dd>
    </>
  );
}
