// /admin/corrections — requests for a correction and replies to an indicator sent through
// /corrections (app.correction_request), oldest first. A moderator marks each accepted, not right,
// or corrected; the sender sees that status on /corrections. Added at integration: the form and
// the console were built in parallel by different sessions.

import { MessageSquareText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { correctionsContent } from '@/app/corrections/content';
import { correctionQueue, countNewCorrections } from '@/app/corrections/review';
import { AdminFrame, AdminSignInPage } from '@/components/admin/AdminFrame';
import { CorrectionReview } from '@/components/admin/CorrectionReview';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { workHeadline } from '@/components/work/WorkCard';
import { currentAdmin } from '@/lib/auth/admin';
import { workSummaries } from '@/lib/contrib/places';
import { countQueue } from '@/lib/contrib/store';
import { sql } from '@/lib/db';
import { formatDateTime, toDigits } from '@/lib/format';
import { indicatorName, languageName } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { workPath } from '@/lib/ids';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t('admin.corrections.heading')} · ${t('admin.page.title')}`, robots: { index: false, follow: false } };
}

const PAGE = 20;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CorrectionsQueuePage({ searchParams }: Props) {
  const admin = await currentAdmin();
  if (!admin) return <AdminSignInPage />;
  const { lang, t } = await getT();
  const after = (await searchParams).after;
  const afterId = typeof after === 'string' && /^\d{1,18}$/.test(after) ? after : null;

  const [rows, total, queueTotal] = await Promise.all([correctionQueue(sql, { after: afterId, limit: PAGE + 1 }), countNewCorrections(sql), countQueue()]);
  const shown = rows.slice(0, PAGE);
  const works = await workSummaries(shown.flatMap((r) => (r.recordId ? [r.recordId] : [])));
  const words = correctionsContent(lang);

  return (
    <AdminFrame admin={admin} active="corrections" queueCount={queueTotal} correctionsCount={total}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-title font-semibold text-fg">{t('admin.corrections.heading')}</h2>
        {total > 0 && <p className="text-small text-muted">{t('admin.corrections.count', { n: total })}</p>}
      </div>
      <p className="mt-1 text-small text-muted">{t('admin.corrections.note')}</p>
      {shown.length === 0 ? (
        <EmptyState icon={MessageSquareText} title={t('admin.corrections.empty')} className="mt-4" />
      ) : (
        <ol className="mt-4 flex flex-col gap-4" data-testid="corrections-queue">
          {shown.map((row) => {
            const work = row.recordId ? works.get(row.recordId) : undefined;
            return (
              <li key={row.id} className="rounded-card border border-line bg-surface p-4" data-testid="correction-item" data-request-id={row.id}>
                <p className="text-caption text-muted num">
                  {t('admin.item.number', { id: toDigits(row.id, lang) })} · <time dateTime={row.createdAt}>{formatDateTime(row.createdAt, lang)}</time> ·{' '}
                  <span className="font-mono">{t('admin.log.device', { id: row.identityId.slice(0, 6) })}</span>
                </p>
                <p className="mt-2 text-small text-fg">
                  <span className="font-semibold">{words.topics[row.topic]}</span> · {words.roles[row.role]} · {t('admin.corrections.writtenIn', { lang: languageName(row.lang) })}
                </p>
                {row.indicator && <p className="text-small text-muted">{t('admin.corrections.indicator', { name: indicatorName(row.indicator, lang) })}</p>}
                <div className="mt-2">
                  <p className="text-caption font-medium text-muted">{t('admin.item.work')}</p>
                  {work ? (
                    <Link href={workPath(work.anchorRecordId)} className="text-body font-semibold">
                      {workHeadline(work, lang)}
                    </Link>
                  ) : (
                    <p className="text-small text-muted">{row.recordId ? t('admin.item.workMissing', { id: row.recordId }) : t('admin.corrections.noWork')}</p>
                  )}
                </div>
                {/* What the sender wrote, as plain text: never markup. */}
                <blockquote lang={row.lang} className="mt-3 rounded-xl border-l-4 border-line bg-surface-2/60 px-3 py-2 text-body whitespace-pre-wrap text-fg" data-testid="correction-message">
                  {row.message}
                </blockquote>
                <div className="mt-3">
                  <ClientMessages namespaces={['admin']}>
                    <CorrectionReview requestId={row.id} />
                  </ClientMessages>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > PAGE && (
        <div className="mt-6 flex justify-center">
          <Link href={`/admin/corrections?after=${shown[shown.length - 1].id}`} className={buttonClass('outline', 'no-underline')}>
            {t('admin.queue.more')}
          </Link>
        </div>
      )}
    </AdminFrame>
  );
}
