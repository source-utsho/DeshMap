'use client';

import { createContext, useContext, useMemo } from 'react';
import { DEFAULT_LANG, translator, type Lang, type Translator } from '@/lib/i18n';

interface I18nValue {
  lang: Lang;
  t: Translator;
}

const I18nContext = createContext<I18nValue>({ lang: DEFAULT_LANG, t: translator(DEFAULT_LANG) });

/** Gives client components the request's language. Server components use getT() from '@/lib/i18n/server'. */
export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const value = useMemo(() => ({ lang, t: translator(lang) }), [lang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
