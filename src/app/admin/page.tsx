// /admin — the moderation queue, oldest first (docs/SPEC.md §8). Signed out, only the sign-in form
// is rendered and nothing is loaded. Owner: the contributions session. Under the queue, the switch
// of the daily queue alert for this browser (worker job queue-alert), then the age of the last good
// backup (deploy/backup.sh); while sign-up is on, the sign-up counts (network step 2, card C13).

import { Inbox } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminAlertSwitch } from '@/components/admin/AdminAlertSwitch';
import { AdminFrame, AdminSignInPage } from '@/components/admin/AdminFrame';
import { BackupStatus } from '@/components/admin/BackupStatus';
import { QueueItemCard } from '@/components/admin/QueueItemCard';
import { SignupCounts } from '@/components/admin/SignupCounts';
import { buttonClass } from '@/components/ui/Button';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { EmptyState } from '@/components/ui/EmptyState';
import { currentAdmin } from '@/lib/auth/admin';
import { workSummaries } from '@/lib/contrib/places';
import { reviewFacts } from '@/lib/contrib/review';
import { countQueue, listQueue } from '@/lib/contrib/store';
import { getT } from '@/lib/i18n/server';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('admin.page.title'), robots: { index: false, follow: false } };
}

const PAGE = 15;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminPage({ searchParams }: Props) {
  const admin = await currentAdmin();
  if (!admin) return <AdminSignInPage />;
  const { t } = await getT();
  const after = (await searchParams).after;
  const afterId = typeof after === 'string' && /^\d{1,16}$/.test(after) ? after : null;

  const [items, total] = await Promise.all([listQueue({ limit: PAGE + 1, afterId }), countQueue()]);
  const shown = items.slice(0, PAGE);
  const works = await workSummaries(shown.flatMap((i) => (i.recordId ? [i.recordId] : [])));
  const facts = await reviewFacts(shown, works);

  return (
    <AdminFrame admin={admin} active="queue" queueCount={total}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-title font-semibold text-fg">{t('admin.queue.heading')}</h2>
        {total > 0 && <p className="text-small text-muted">{t('admin.queue.count', { n: total })}</p>}
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={Inbox} title={t('admin.queue.empty')} className="mt-4" />
      ) : (
        <ol className="mt-4 flex flex-col gap-4" data-testid="queue">
          {shown.map((item) => (
            <li key={item.id}>
              <QueueItemCard item={item} work={(item.recordId ? works.get(item.recordId) : null) ?? null} facts={facts.get(item.id)} mode="queue" />
            </li>
          ))}
        </ol>
      )}
      {items.length > PAGE && (
        <div className="mt-6 flex justify-center">
          <Link href={`/admin?after=${shown[shown.length - 1].id}`} className={buttonClass('outline', 'no-underline')}>
            {t('admin.queue.more')}
          </Link>
        </div>
      )}
      <div className="mt-8">
        <ClientMessages namespaces={['admin']}>
          <AdminAlertSwitch />
        </ClientMessages>
      </div>
      <div className="mt-4">
        <BackupStatus />
      </div>
      {netSignup() && (
        <div className="mt-4">
          <SignupCounts />
        </div>
      )}
    </AdminFrame>
  );
}
