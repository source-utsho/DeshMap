// The one place user-facing words come from. Works on the server and in the browser.
//
//   const t = translator(lang);
//   t('count.works', { n: 42 })   → "৪২টি কাজ" / "42 works"
//
// Number values are grouped and printed in the language's digits (12,345 → "১২,৩৪৫"). Anything that
// needs lakh/crore or a date is formatted with src/lib/format first and passed in as a string.
// A message with placeholders has to be given a value for each of them: the type says which.
// English counts can need two forms ({ one, other }); the form is chosen by the value `n`.

import { formatNumber } from '../format';
import { bn, type MessageKey } from './bn';
import { en } from './en';
import type { Lang } from './lang';

export * from './lang';
export * from './glossary';
export type { MessageKey };

/** A message, or a count message in its two English forms: one ("1 work") and other ("2 works"). */
export type Message = string | { one: string; other: string };

const DICTIONARIES: Record<Lang, Record<MessageKey, Message>> = { bn, en };

/** The placeholder names in a message: "{n} of {total}" → "n" | "total". */
type Placeholders<S> = S extends `${string}{${infer Name}}${infer Rest}` ? Name | Placeholders<Rest> : never;

export type MessageValues = Record<string, string | number>;

/** The values argument a key takes: none when its message has no placeholders, else one per name. */
export type ValuesFor<K extends MessageKey> = [Placeholders<(typeof bn)[K]>] extends [never]
  ? []
  : [values: Record<Placeholders<(typeof bn)[K]>, string | number>];

function pick(message: Message, values: MessageValues | undefined): string {
  if (typeof message === 'string') return message;
  return values?.n === 1 ? message.one : message.other;
}

export function t<K extends MessageKey>(lang: Lang, key: K, ...args: ValuesFor<K>): string {
  const values = args[0] as MessageValues | undefined;
  const template = pick(DICTIONARIES[lang][key], values);
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = values[name];
    // Left visible rather than printed as "undefined"; the type already asks for every value.
    if (value === undefined) return whole;
    return typeof value === 'number' ? formatNumber(value, lang, { maxDecimals: 2 }) : value;
  });
}

export type Translator = <K extends MessageKey>(key: K, ...args: ValuesFor<K>) => string;

export function translator(lang: Lang): Translator {
  return (key, ...args) => t(lang, key, ...args);
}

/** Every key, for tests and for the styleguide. */
export const MESSAGE_KEYS = Object.keys(bn) as MessageKey[];
