// The types of the message catalog, kept apart from its values so that any module can name a key
// without pulling every word of the product into the browser.

import type { BN } from './index';

/** One file pair per namespace (messages/bn/<ns>.ts, messages/en/<ns>.ts). A feature owns its namespace. */
export const NAMESPACES = [
  'common',
  'map',
  'feed',
  'work',
  'place',
  'firm',
  'office',
  'search',
  'data',
  'contrib',
  'admin',
  'follow',
  'offline',
  'share',
  'ai',
  'about',
  'live',
  'camera',
  'story',
  'loc',
  'capture',
  'now',
  'join',
  'posts',
  'compose',
  'asks',
  'postrules',
] as const;
export type Namespace = (typeof NAMESPACES)[number];

type Catalog = typeof BN;

/** Every key of the product: `<namespace>.<key in that namespace's file>`, e.g. "feed.section.underWay". */
export type MessageKey = { [NS in Namespace]: `${NS}.${keyof Catalog[NS] & string}` }[Namespace];

/** The Bangla message of a key: the source the placeholders are read from. */
export type SourceMessage<K extends MessageKey> = K extends `${infer NS extends Namespace}.${infer Rest}`
  ? Rest extends keyof Catalog[NS]
    ? Catalog[NS][Rest]
    : never
  : never;

/** The placeholder names in a message: "{n} of {total}" → "n" | "total". */
export type Placeholders<S> = S extends `${string}{${infer Name}}${infer Rest}` ? Name | Placeholders<Rest> : never;

/** The values argument a key takes: none when its message has no placeholders, else one per name. */
export type ValuesFor<K extends MessageKey> = [Placeholders<SourceMessage<K>>] extends [never]
  ? []
  : [values: Record<Placeholders<SourceMessage<K>>, string | number>];
