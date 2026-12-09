// ROUTE STUB — owner: the follow/offline session (dev port 3247).
// TODO(follow): followed places, works and firms (device storage for visitors, the account when
// signed in) with what is new since the last visit; Web Push settings.

import type { Metadata } from 'next';
import { PageFrame } from '@/components/shell/PageFrame';
import { EmptyState } from '@/components/ui/EmptyState';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('follow.page.title'), robots: { index: false } };
}

export default async function FollowingPage() {
  const { t } = await getT();
  return (
    <PageFrame stub>
      <h1 className="text-page font-bold text-fg">{t('follow.page.title')}</h1>
      <EmptyState title={t('follow.page.empty')} className="mt-5" />
    </PageFrame>
  );
}
