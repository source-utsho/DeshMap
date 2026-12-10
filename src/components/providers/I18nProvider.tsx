'use client';

import { createContext, useContext, useMemo } from 'react';
import { makeTranslator, type MessageBundle, type Translator } from '@/lib/i18n/core';
import { DEFAULT_LANG, type Lang } from '@/lib/i18n/lang';

interface I18nValue {
  lang: Lang;
  t: Translator;
  /** The namespaces this part of the page has; a nested provider adds to them. */
  messages: MessageBundle;
}

const reported = new Set<string>();

function reportMissing(key: string): void {
  if (reported.has(key)) return;
  reported.add(key);
  // A key whose namespace the server did not send: wrap the component in <ClientMessages namespaces={[…]}>
  // (docs/ARCHITECTURE.md "i18n"). Short: the words ship with the map route, which has no bytes to spare.
  console.error(`i18n: "${key}" not sent`);
}

const I18nContext = createContext<I18nValue>({
  lang: DEFAULT_LANG,
  messages: {},
  t: makeTranslator(DEFAULT_LANG, {}, reportMissing),
});

/**
 * Gives client components the request's language and the words the server sent with the page
 * (only the language being read, only the namespaces asked for — the catalog is never bundled).
 * The root layout sends CLIENT_NAMESPACES; <ClientMessages> adds more for one part of a page.
 * Server components use getT() from '@/lib/i18n/server'.
 */
export function I18nProvider({ lang, messages, children }: { lang: Lang; messages: MessageBundle; children: React.ReactNode }) {
  const parent = useContext(I18nContext);
  const value = useMemo(() => {
    const merged = parent.lang === lang ? { ...parent.messages, ...messages } : messages;
    return { lang, messages: merged, t: makeTranslator(lang, merged, reportMissing) };
  }, [lang, messages, parent]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): Pick<I18nValue, 'lang' | 't'> {
  return useContext(I18nContext);
}
