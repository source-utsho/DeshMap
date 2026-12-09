// ROUTE STUB — owner: to be assigned (about and corrections pages).
// TODO(about): what DeshMap is, who makes it, where the data comes from, how to reach us.

import type { Metadata } from 'next';
import { PageFrame } from '@/components/shell/PageFrame';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('about.page.title') };
}

export default async function AboutPage() {
  const { t } = await getT();
  return (
    <PageFrame stub>
      <h1 className="text-page font-bold text-fg">{t('about.page.title')}</h1>
      <p className="mt-2 text-body text-muted">{t('common.app.description')}</p>
    </PageFrame>
  );
}
