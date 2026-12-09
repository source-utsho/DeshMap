// /admin/blocked — device identities a moderator has blocked, and the way to lift a block.

import { Ban } from 'lucide-react';
import type { Metadata } from 'next';
import { AdminFrame, AdminSignInPage } from '@/components/admin/AdminFrame';
import { UnblockButton } from '@/components/admin/UnblockButton';
import { reasonText } from '@/components/contrib/words';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { EmptyState } from '@/components/ui/EmptyState';
import { currentAdmin } from '@/lib/auth/admin';
import { countQueue, listBlocked } from '@/lib/contrib/store';
import { formatDate } from '@/lib/format';
import { getT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t('admin.blocked.heading')} · ${t('admin.page.title')}`, robots: { index: false, follow: false } };
}

export default async function BlockedPage() {
  const admin = await currentAdmin();
  if (!admin) return <AdminSignInPage />;
  const { lang, t } = await getT();
  const [rows, total] = await Promise.all([listBlocked(), countQueue()]);

  return (
    <AdminFrame admin={admin} active="blocked" queueCount={total}>
      <h2 className="text-title font-semibold text-fg">{t('admin.blocked.heading')}</h2>
      {rows.length === 0 ? (
        <EmptyState icon={Ban} title={t('admin.blocked.empty')} className="mt-4" />
      ) : (
        <ul className="mt-4 flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="blocked">
          {rows.map((row) => (
            <li key={row.identityId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid="blocked-row">
              <div className="min-w-0">
                <p className="font-mono text-small text-fg">{t('admin.log.device', { id: row.identityId.slice(0, 6) })}</p>
                <p className="text-small text-muted">
                  {t('admin.blocked.since', { date: formatDate(row.blockedAt, lang) })} · {t('admin.item.reason', { reason: reasonText(row.reason, t) ?? '' })}
                </p>
              </div>
              <ClientMessages namespaces={['admin']}>
                <UnblockButton identityId={row.identityId} />
              </ClientMessages>
            </li>
          ))}
        </ul>
      )}
    </AdminFrame>
  );
}
