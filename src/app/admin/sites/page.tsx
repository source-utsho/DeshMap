// /admin/sites — sites (pins and road lines) visitors said "no" to (docs/LOCATE.md method 8): one
// "no" puts a site here to look at again; two hide the pin while the gate citizen_confirm is open.
// Owner: capture (X4).

import { MapPinCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminFrame, AdminSignInPage } from '@/components/admin/AdminFrame';
import { siteWords } from '@/components/contrib/words';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/EmptyState';
import { workHeadline } from '@/components/work/WorkCard';
import { currentAdmin } from '@/lib/auth/admin';
import { workSummaries } from '@/lib/contrib/places';
import { confirmGateOpen, countQueue, sitesInQuestion } from '@/lib/contrib/store';
import { formatAgo, formatNumber } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { workPath } from '@/lib/ids';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t('admin.sites.title')} · ${t('admin.page.title')}`, robots: { index: false, follow: false } };
}

export default async function SitesPage() {
  const admin = await currentAdmin();
  if (!admin) return <AdminSignInPage />;
  const { lang, t } = await getT();
  const [rows, total, gateOpen] = await Promise.all([sitesInQuestion(), countQueue(), confirmGateOpen()]);
  const works = await workSummaries(rows.map((r) => r.recordId));

  return (
    <AdminFrame admin={admin} active="sites" queueCount={total}>
      <h2 className="text-title font-semibold text-fg">{t('admin.sites.heading')}</h2>
      <p className="mt-1 max-w-prose text-small text-muted">{t('admin.sites.note')}</p>
      {!gateOpen && <p className="mt-2 max-w-prose text-small font-medium text-fg" data-testid="sites-gate-closed">{t('admin.sites.gateClosed')}</p>}
      {rows.length === 0 ? (
        <EmptyState icon={MapPinCheck} title={t('admin.sites.empty')} className="mt-4" />
      ) : (
        <ul className="mt-4 flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="sites">
          {rows.map((row) => {
            const work = works.get(row.recordId) ?? null;
            return (
              <li key={`${row.recordId} ${row.placeKey}`} className="flex flex-col gap-1 px-4 py-3" data-testid="site-row" data-outcome={row.outcome}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('rounded-full px-2 text-caption font-semibold', row.outcome === 'disputed' ? 'bg-st-overdue text-white' : 'bg-surface-2 text-fg')}>
                    {t(row.outcome === 'disputed' ? 'admin.sites.disputed' : 'admin.sites.review')}
                  </span>
                  <Link href={workPath(work?.anchorRecordId ?? row.recordId)} className="text-small font-semibold">
                    {work ? workHeadline(work, lang) : row.recordId}
                  </Link>
                </div>
                <p className="text-small text-fg">{siteWords(row.placeKey, t)}</p>
                <p className="text-caption text-muted">
                  {t('admin.sites.counts', { yes: formatNumber(row.yes, lang), no: formatNumber(row.no, lang), notSure: formatNumber(row.notSure, lang) })} · {formatAgo(row.lastAt, lang)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </AdminFrame>
  );
}
