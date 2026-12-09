// ROUTE STUB — owner: to be assigned (about and corrections pages).
// TODO(corrections): how to ask for a correction or reply to an indicator; every indicator links
// here (docs/SPEC.md §7). A reply form, if any, uses src/lib/http and src/lib/identity.

import type { Metadata } from 'next';
import { PageFrame } from '@/components/shell/PageFrame';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('about.corrections.title') };
}

export default async function CorrectionsPage() {
  const { t } = await getT();
  return (
    <PageFrame stub>
      <h1 className="text-page font-bold text-fg">{t('about.corrections.title')}</h1>
    </PageFrame>
  );
}
