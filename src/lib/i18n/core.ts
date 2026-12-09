// How a message becomes text. No dictionary is imported here, so this file is cheap for the browser:
// the server translates from the whole catalog (./messages), the browser from the namespaces the page
// sent it (src/components/providers/I18nProvider.tsx).

import { formatNumber } from '../format';
import type { Lang } from './lang';
import type { MessageKey, ValuesFor } from './messages/types';

/** A message, or a count message in its two English forms: one ("1 work") and other ("2 works"). */
export type Message = string | { one: string; other: string };

export type MessageValues = Record<string, string | number>;

/** The English (or any further) translation of a namespace: every Bangla key, nothing else. */
export type Translation<Source> = { [K in keyof Source]: Message };

/** Some namespaces of one language, as sent to the browser: `{ common: {...}, feed: {...} }`. */
export type MessageBundle = Partial<Record<string, Record<string, Message>>>;

export type Translator = <K extends MessageKey>(key: K, ...args: ValuesFor<K>) => string;

function pick(message: Message, values: MessageValues | undefined): string {
  if (typeof message === 'string') return message;
  return values?.n === 1 ? message.one : message.other;
}

/** "feed.section.open" → ["feed", "section.open"]. Namespaces never contain a dot. */
export function splitKey(key: string): [string, string] {
  const dot = key.indexOf('.');
  return dot < 0 ? ['', key] : [key.slice(0, dot), key.slice(dot + 1)];
}

export function lookup(bundle: MessageBundle, key: string): Message | undefined {
  const [ns, rest] = splitKey(key);
  return bundle[ns]?.[rest];
}

/**
 * Fills the placeholders of a message. Numbers are grouped and printed in the language's digits
 * (12345 → "১২,৩৪৫"); anything that needs lakh/crore or a date is formatted with src/lib/format
 * first and passed in as a string.
 */
export function fill(message: Message, lang: Lang, values?: MessageValues): string {
  const template = pick(message, values);
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = values[name];
    // Left visible rather than printed as "undefined"; the type already asks for every value.
    if (value === undefined) return whole;
    return typeof value === 'number' ? formatNumber(value, lang, { maxDecimals: 2 }) : value;
  });
}

/**
 * A translator over a bundle of messages. A key whose namespace was not sent comes back as the key
 * itself and is reported once, so a missing <ClientMessages> shows up in development and in the
 * end-to-end tests (they fail on console errors) instead of as a blank.
 */
export function makeTranslator(lang: Lang, bundle: MessageBundle, onMissing?: (key: string) => void): Translator {
  return ((key: string, ...args: [MessageValues?]) => {
    const message = lookup(bundle, key);
    if (message === undefined) {
      onMissing?.(key);
      return key;
    }
    return fill(message, lang, args[0]);
  }) as Translator;
}
