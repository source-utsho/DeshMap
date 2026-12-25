'use client';

import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { compose as composeBn } from '@/lib/i18n/messages/bn/compose';
import { compose as composeEn } from '@/lib/i18n/messages/en/compose';

const WORDS = { bn: { compose: composeBn }, en: { compose: composeEn } };

/** The words of the post sheet and the cameras, which come with their code and not with the page. */
export function ComposeWords({ children }: { children: React.ReactNode }) {
  const { lang } = useI18n();
  return (
    <I18nProvider lang={lang} messages={WORDS[lang]}>
      {children}
    </I18nProvider>
  );
}
