// /terms — the rules for using DeshMap and for what a citizen sends (docs/SPEC.md "Routes"). A
// server page with no script. Words: ./content.ts (both languages).

import type { Metadata } from 'next';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { PageFrame } from '@/components/shell/PageFrame';
import { getT } from '@/lib/i18n/server';
import { termsContent } from './content';

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getT();
  return { title: t('about.terms.title'), description: termsContent(lang).meta.description };
}

export default async function TermsPage() {
  const { lang, t } = await getT();
  const c = termsContent(lang);
  return (
    <PageFrame>
      <LegalDoc
        testId="terms-page"
        title={t('about.terms.title')}
        lead={c.lead}
        notice={c.notice}
        checked={c.checked}
        contentsLabel={c.contents}
        sections={c.sections}
        moreLabel={c.more.label}
        more={[
          { href: '/privacy', title: c.more.privacy, body: c.more.privacyBody },
          { href: '/corrections', title: c.more.corrections, body: c.more.correctionsBody },
        ]}
      />
    </PageFrame>
  );
}
