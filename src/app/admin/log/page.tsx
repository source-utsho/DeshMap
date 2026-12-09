// /admin/log — every sign-in and decision of the console, newest first (docs/SPEC.md §8).

import { ScrollText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { REVIEW_STATUSES, type ReviewStatus } from '@/app/corrections/review';
import { AdminFrame, AdminSignInPage } from '@/components/admin/AdminFrame';
import { reasonText } from '@/components/contrib/words';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/EmptyState';
import { currentAdmin } from '@/lib/auth/admin';
import { countQueue, listLog } from '@/lib/contrib/store';
import { formatDateTime, toDigits } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { workPath } from '@/lib/ids';

export const dynamic = 'force-dynamic';

const isReviewStatus = (value: unknown): value is ReviewStatus => (REVIEW_STATUSES as readonly unknown[]).includes(value);

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t('admin.log.heading')} · ${t('admin.page.title')}`, robots: { index: false, follow: false } };
}

const PAGE = 50;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LogPage({ searchParams }: Props) {
  const admin = await currentAdmin();
  if (!admin) return <AdminSignInPage />;
  const { lang, t } = await getT();
  const before = (await searchParams).before;
  const beforeId = typeof before === 'string' && /^\d{1,16}$/.test(before) ? before : null;
  const [rows, total] = await Promise.all([listLog({ limit: PAGE + 1, beforeId }), countQueue()]);
  const shown = rows.slice(0, PAGE);

  return (
    <AdminFrame admin={admin} active="log" queueCount={total}>
      <h2 className="text-title font-semibold text-fg">{t('admin.log.heading')}</h2>
      <p className="mt-1 text-small text-muted">{t('admin.log.note')}</p>
      {shown.length === 0 ? (
        <EmptyState icon={ScrollText} title={t('admin.log.empty')} className="mt-4" />
      ) : (
        <ol className="mt-4 flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="log">
          {shown.map((row) => {
            const reason = reasonText(row.reason, t);
            return (
              <li key={row.id} className="grid gap-x-4 gap-y-0.5 px-4 py-3 text-small sm:grid-cols-[11rem_minmax(0,1fr)]" data-testid="log-row" data-action={row.action}>
                <time dateTime={row.at} className="text-caption text-muted num">
                  {formatDateTime(row.at, lang)}
                </time>
                <div className="min-w-0">
                  <p className="text-fg">
                    <span className="font-semibold">{row.actor}</span> ·{' '}
                    <span className={cn(row.action === 'sign_in_failed' && 'font-medium text-st-overdue')}>{t(`admin.log.action.${row.action}`)}</span>
                    {row.action === 'correction' && isReviewStatus(row.detail.status) && (
                      <>
                        {' '}
                        · {t('admin.log.item', { id: toDigits(String(row.detail.request_id), lang) })}: {t(`admin.corrections.status.${row.detail.status}`)}
                      </>
                    )}
                    {row.contributionId && (
                      <>
                        {' '}
                        ·{' '}
                        {row.recordId ? (
                          <Link href={workPath(row.recordId)}>{t('admin.log.item', { id: toDigits(row.contributionId, lang) })}</Link>
                        ) : (
                          t('admin.log.item', { id: toDigits(row.contributionId, lang) })
                        )}
                      </>
                    )}
                    {row.identityId && <span className="font-mono text-caption text-muted"> · {t('admin.log.device', { id: row.identityId.slice(0, 6) })}</span>}
                  </p>
                  {reason && <p className="text-muted">{t('admin.item.reason', { reason })}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > PAGE && (
        <div className="mt-6 flex justify-center">
          <Link href={`/admin/log?before=${shown[shown.length - 1].id}`} className={buttonClass('outline', 'no-underline')}>
            {t('admin.log.more')}
          </Link>
        </div>
      )}
    </AdminFrame>
  );
}
