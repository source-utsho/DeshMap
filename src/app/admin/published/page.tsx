// /admin/published — approved items, newest decision first, to take down what should not be up.

import { ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminFrame, AdminSignInPage } from '@/components/admin/AdminFrame';
import { QueueItemCard } from '@/components/admin/QueueItemCard';
import { buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { currentAdmin } from '@/lib/auth/admin';
import { workSummaries } from '@/lib/contrib/places';
import { reviewFacts } from '@/lib/contrib/review';
import { countQueue, listDecided } from '@/lib/contrib/store';
import { getT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t('admin.published.heading')} · ${t('admin.page.title')}`, robots: { index: false, follow: false } };
}

const PAGE = 15;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PublishedPage({ searchParams }: Props) {
  const admin = await currentAdmin();
  if (!admin) return <AdminSignInPage />;
  const { t } = await getT();
  const before = (await searchParams).before;
  const beforeId = typeof before === 'string' && /^\d{1,16}$/.test(before) ? before : null;

  const [items, total] = await Promise.all([listDecided({ status: 'approved', limit: PAGE + 1, beforeId }), countQueue()]);
  const shown = items.slice(0, PAGE);
  const works = await workSummaries(shown.flatMap((i) => (i.recordId ? [i.recordId] : [])));
  const facts = await reviewFacts(shown, works);

  return (
    <AdminFrame admin={admin} active="published" queueCount={total}>
      <h2 className="text-title font-semibold text-fg">{t('admin.published.heading')}</h2>
      <p className="mt-1 text-small text-muted">{t('admin.published.note')}</p>
      {shown.length === 0 ? (
        <EmptyState icon={ShieldCheck} title={t('admin.published.empty')} className="mt-4" />
      ) : (
        <ol className="mt-4 flex flex-col gap-4" data-testid="published">
          {shown.map((item) => (
            <li key={item.id}>
              <QueueItemCard item={item} work={(item.recordId ? works.get(item.recordId) : null) ?? null} facts={facts.get(item.id)} mode="published" />
            </li>
          ))}
        </ol>
      )}
      {items.length > PAGE && (
        <div className="mt-6 flex justify-center">
          <Link href={`/admin/published?before=${shown[shown.length - 1].id}`} className={buttonClass('outline', 'no-underline')}>
            {t('admin.queue.more')}
          </Link>
        </div>
      )}
    </AdminFrame>
  );
}
