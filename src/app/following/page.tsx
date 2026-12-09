// /following (docs/SPEC.md §9): what this device follows and what is new in it. Owner: the
// follow/offline session. The list lives on the device, so the page is the same for everyone and
// the content is drawn in the browser (src/components/follow/FollowingView.tsx); the service
// worker saves it like any page, and offline it shows the last answer it had.

import type { Metadata } from 'next';
import { FollowingView } from '@/components/follow/FollowingView';
import { PageFrame } from '@/components/shell/PageFrame';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('follow.page.title'), robots: { index: false } };
}

export default async function FollowingPage() {
  const { t } = await getT();
  return (
    <PageFrame>
      <h1 className="text-page font-bold text-fg">{t('follow.page.title')}</h1>
      <p className="mt-1 text-body text-muted">{t('follow.page.intro')}</p>
      <FollowingView />
    </PageFrame>
  );
}
