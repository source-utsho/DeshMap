// The one place user-facing words come from. Works on the server and in the browser.
//
//   const t = translator(lang);
//   t('count.works', { n: 42 })   → "৪২টি কাজ" / "42 works"
//
// Numbers passed as values are printed in the language's digits; anything that needs lakh/crore or a
// date is formatted with src/lib/format first and passed in as a string.

import { toDigits } from '../format';
import { bn, type MessageKey } from './bn';
import { en } from './en';
import type { Lang } from './lang';

export * from './lang';
export * from './glossary';
export type { MessageKey };

const DICTIONARIES: Record<Lang, Record<MessageKey, string>> = { bn, en };

export type MessageValues = Record<string, string | number>;

export function t(lang: Lang, key: MessageKey, values?: MessageValues): string {
  const template = DICTIONARIES[lang][key];
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = values[name];
    if (value === undefined) return whole;
    return typeof value === 'number' ? toDigits(value, lang) : value;
  });
}

export type Translator = (key: MessageKey, values?: MessageValues) => string;

export function translator(lang: Lang): Translator {
  return (key, values) => t(lang, key, values);
}

/** Every key, for tests and for the styleguide. */
export const MESSAGE_KEYS = Object.keys(bn) as MessageKey[];
