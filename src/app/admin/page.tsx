// ROUTE STUB — owner: the contributions session (dev port 3246).
// TODO(admin): sign-in with DESHMAP_ADMIN_KEY, the moderation queue (oldest first), approve /
// reject (with a reason) / remove, the audit log, blocking an identity (app.identity.blocked_at).
// Until then this page shows nothing but its title.

import type { Metadata } from 'next';
import { PageFrame } from '@/components/shell/PageFrame';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('admin.page.title'), robots: { index: false, follow: false } };
}

export default async function AdminPage() {
  const { t } = await getT();
  return (
    <PageFrame stub width="wide">
      <h1 className="text-page font-bold text-fg">{t('admin.page.title')}</h1>
    </PageFrame>
  );
}
