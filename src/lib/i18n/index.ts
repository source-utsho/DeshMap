// The light half of i18n, safe to import anywhere (server, browser, worker): languages, the
// glossary of fixed vocabulary, place-name grammar and the types of the message catalog.
//
// Words from the message catalog:
//   server components, routes:  const { lang, t } = await getT();   (from '@/lib/i18n/server')
//   client components:          const { lang, t } = useI18n();      (from '@/components/providers/I18nProvider')
//   a fixed language (worker, the offline page): t(lang, key)       (from '@/lib/i18n/messages')
//
//   t('common.count.works', { n: 42 })   → "৪২টি কাজ" / "42 works"
//
// Keys are `<namespace>.<key>`; each namespace is a file pair in messages/bn and messages/en, owned
// by one feature (docs/ARCHITECTURE.md "i18n"). This module does not import the catalog, so it adds
// no words to the browser bundle.

export * from './lang';
export * from './glossary';
export * from './place-name';
export type { Message, MessageBundle, MessageValues, Translation, Translator } from './core';
export { NAMESPACES, type MessageKey, type Namespace, type Placeholders, type SourceMessage, type ValuesFor } from './messages/types';
