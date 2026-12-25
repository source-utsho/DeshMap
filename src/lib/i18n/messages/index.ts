// The whole message catalog: every namespace in both languages. Importing this module brings every
// word of the product with it, so it is for the server (getT in ../server.ts), scripts, the worker
// and tests. Browser code translates with useI18n() from the namespaces the page sent it
// (src/components/providers/I18nProvider.tsx, ClientMessages.tsx).
//
// Adding words: put them in messages/bn/<namespace>.ts and messages/en/<namespace>.ts — the files of
// the feature you own. This index lists every namespace already and never needs editing for that.

import type { Lang } from '../lang';
import { fill, lookup, makeTranslator, type Message, type MessageBundle, type Translator } from '../core';
import { NAMESPACES, type MessageKey, type Namespace, type ValuesFor } from './types';

import { about as bnAbout } from './bn/about';
import { admin as bnAdmin } from './bn/admin';
import { ai as bnAi } from './bn/ai';
import { common as bnCommon } from './bn/common';
import { contrib as bnContrib } from './bn/contrib';
import { data as bnData } from './bn/data';
import { feed as bnFeed } from './bn/feed';
import { firm as bnFirm } from './bn/firm';
import { follow as bnFollow } from './bn/follow';
import { map as bnMap } from './bn/map';
import { office as bnOffice } from './bn/office';
import { offline as bnOffline } from './bn/offline';
import { place as bnPlace } from './bn/place';
import { search as bnSearch } from './bn/search';
import { share as bnShare } from './bn/share';
import { work as bnWork } from './bn/work';
import { live as bnLive } from './bn/live';
import { camera as bnCamera } from './bn/camera';
import { story as bnStory } from './bn/story';
import { loc as bnLoc } from './bn/loc';
import { capture as bnCapture } from './bn/capture';
import { now as bnNow } from './bn/now';
import { join as bnJoin } from './bn/join';
import { posts as bnPosts } from './bn/posts';
import { compose as bnCompose } from './bn/compose';
import { asks as bnAsks } from './bn/asks';
import { postrules as bnPostrules } from './bn/postrules';

import { about as enAbout } from './en/about';
import { admin as enAdmin } from './en/admin';
import { ai as enAi } from './en/ai';
import { common as enCommon } from './en/common';
import { contrib as enContrib } from './en/contrib';
import { data as enData } from './en/data';
import { feed as enFeed } from './en/feed';
import { firm as enFirm } from './en/firm';
import { follow as enFollow } from './en/follow';
import { map as enMap } from './en/map';
import { office as enOffice } from './en/office';
import { offline as enOffline } from './en/offline';
import { place as enPlace } from './en/place';
import { search as enSearch } from './en/search';
import { share as enShare } from './en/share';
import { work as enWork } from './en/work';
import { live as enLive } from './en/live';
import { camera as enCamera } from './en/camera';
import { story as enStory } from './en/story';
import { loc as enLoc } from './en/loc';
import { capture as enCapture } from './en/capture';
import { now as enNow } from './en/now';
import { join as enJoin } from './en/join';
import { posts as enPosts } from './en/posts';
import { compose as enCompose } from './en/compose';
import { asks as enAsks } from './en/asks';
import { postrules as enPostrules } from './en/postrules';

export { NAMESPACES };
export type { MessageKey, Namespace, ValuesFor };

/** Bangla, the source: its keys and placeholders define every other language. */
export const BN = {
  common: bnCommon,
  map: bnMap,
  feed: bnFeed,
  work: bnWork,
  place: bnPlace,
  firm: bnFirm,
  office: bnOffice,
  search: bnSearch,
  data: bnData,
  contrib: bnContrib,
  admin: bnAdmin,
  follow: bnFollow,
  offline: bnOffline,
  share: bnShare,
  ai: bnAi,
  about: bnAbout,
  live: bnLive,
  camera: bnCamera,
  story: bnStory,
  loc: bnLoc,
  capture: bnCapture,
  now: bnNow,
  join: bnJoin,
  posts: bnPosts,
  compose: bnCompose,
  asks: bnAsks,
  postrules: bnPostrules,
} as const satisfies Record<Namespace, Record<string, string>>;

const EN = {
  common: enCommon,
  map: enMap,
  feed: enFeed,
  work: enWork,
  place: enPlace,
  firm: enFirm,
  office: enOffice,
  search: enSearch,
  data: enData,
  contrib: enContrib,
  admin: enAdmin,
  follow: enFollow,
  offline: enOffline,
  share: enShare,
  ai: enAi,
  about: enAbout,
  live: enLive,
  camera: enCamera,
  story: enStory,
  loc: enLoc,
  capture: enCapture,
  now: enNow,
  join: enJoin,
  posts: enPosts,
  compose: enCompose,
  asks: enAsks,
  postrules: enPostrules,
} satisfies Record<Namespace, Record<string, Message>>;

export const CATALOG: Record<Lang, Record<Namespace, Record<string, Message>>> = { bn: BN, en: EN };

/**
 * The namespaces every page sends to the browser (the root layout): what the map shell, the feed,
 * the search overlay, follow and share buttons and the offline notice need. A page whose client
 * components need another namespace wraps them in <ClientMessages namespaces={[...]}>.
 */
export const CLIENT_NAMESPACES = ['common', 'map', 'feed', 'search', 'follow', 'share', 'offline'] as const satisfies readonly Namespace[];

/** Some namespaces of one language, to hand to the browser. */
export function messagesFor(lang: Lang, namespaces: readonly Namespace[]): MessageBundle {
  const out: MessageBundle = {};
  for (const ns of namespaces) out[ns] = CATALOG[lang][ns];
  return out;
}

/** Every key, for tests and for the styleguide. */
export const MESSAGE_KEYS = NAMESPACES.flatMap((ns) => Object.keys(BN[ns]).map((key) => `${ns}.${key}`)) as MessageKey[];

export function t<K extends MessageKey>(lang: Lang, key: K, ...args: ValuesFor<K>): string {
  const message = lookup(CATALOG[lang], key);
  // Unreachable through the types; a key built at run time from bad data shows as itself.
  if (message === undefined) return key;
  return fill(message, lang, args[0] as Record<string, string | number> | undefined);
}

export function translator(lang: Lang): Translator {
  return makeTranslator(lang, CATALOG[lang]);
}
