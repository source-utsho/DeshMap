// ROUTE STUB — owner: the contributions session (dev port 3246).
// TODO(contrib): sign in with a passkey (display name only), my reports and photos with their
// status, alerts. The anonymous device identity (src/lib/identity) is what an account builds on.

import type { Metadata } from 'next';
import { PageFrame } from '@/components/shell/PageFrame';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { ThemeSwitch } from '@/components/ui/ThemeSwitch';
import { getT, getThemeChoice } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('contrib.me.title'), robots: { index: false } };
}

export default async function MePage() {
  const { t } = await getT();
  return (
    <PageFrame stub>
      <h1 className="text-page font-bold text-fg">{t('contrib.me.title')}</h1>
      <div className="mt-5 flex flex-wrap gap-3">
        <LanguageSwitch />
        <ThemeSwitch serverChoice={await getThemeChoice()} />
      </div>
    </PageFrame>
  );
}
