// /privacy — what DeshMap learns about a person, what it keeps and for how long (docs/SPEC.md
// "Routes"). A server page with no script. Words: ./content.ts; numbers: src/lib/legal/facts.ts.

import type { Metadata } from 'next';
import { LegalDoc } from '@/components/legal/LegalDoc';
import { PageFrame } from '@/components/shell/PageFrame';
import { formatDuration } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { cookiesListed } from '@/lib/legal/facts';
import { privacyContent } from './content';

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getT();
  return { title: t('about.privacy.title'), description: privacyContent(lang).meta.description };
}

export default async function PrivacyPage() {
  const { lang, t } = await getT();
  const c = privacyContent(lang);
  // A list, not a table: three columns do not fit 360 px with the Bangla words.
  const cookies = (
    <dl className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="privacy-cookies">
      {cookiesListed().map((k) => (
        <div key={k.key} className="px-4 py-3">
          <dt>
            <span className="sr-only">{c.cookies.name}: </span>
            <code lang="en" className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[0.875em] text-fg">
              {k.name}
            </code>
          </dt>
          <dd className="mt-1 text-small text-fg">
            <span className="sr-only">{c.cookies.what}: </span>
            {c.cookies.rows[k.key]}
          </dd>
          <dd className="mt-1 text-small text-muted">
            {c.cookies.kept}: {formatDuration(k.maxAgeSec, lang)}
          </dd>
        </div>
      ))}
    </dl>
  );
  return (
    <PageFrame>
      <LegalDoc
        testId="privacy-page"
        title={t('about.privacy.title')}
        lead={c.lead}
        notice={c.notice}
        checked={c.checked}
        contentsLabel={c.contents}
        sections={c.sections}
        slots={{ cookies }}
        moreLabel={c.more.label}
        more={[
          { href: '/terms', title: c.more.terms, body: c.more.termsBody },
          { href: '/corrections', title: c.more.corrections, body: c.more.correctionsBody },
        ]}
      />
    </PageFrame>
  );
}
