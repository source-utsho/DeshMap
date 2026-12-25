// DeshMap's own words stay neutral (docs/specs/network-3-posts, C29): no screen sums up what posts
// say about a work, a firm or an office. No score, no badge, no ranking, no count of complaints. How
// many posts a page has, and the likes and comments of one post, are counts and may be said.
//
// This holds the words of the namespace `posts` and what the components of posts are given. If it
// fails for a word that sums up nothing, change the word: a reader would stumble over it too.

import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { posts as bn } from '@/lib/i18n/messages/bn/posts';
import { posts as en } from '@/lib/i18n/messages/en/posts';

const SUMS_UP =
  /^(scor(e[ds]?|ing)|rank(s|ed|ing|ings)?|rat(ed|ing|ings)|stars?|badges?|medals?|verdicts?|reputations?|karma|points?|grades?|sentiments?|positives?|negatives?|averages?|percent(age)?|trend(s|ing)?|popular(ity)?|best|worst|trust(ed|worthy)?|credib(le|ility)|complaints?|allegations?|accus(ed|ation|ations)|corrupt(ion)?|offend(er|ers))$/i;
const SUMS_UP_BN = /স্কোর|র.?্যাঙ্ক|র.?্যাংক|রেটিং|তারকা|ব্যাজ|সেরা|জনপ্রিয়|অভিযোগ|দুর্নীতি|বিশ্বস্ত|খ্যাতি|শতাংশ|(^|\s)(গড়ে|রায়)(\s|$)/;

/** The words of a sentence, a key ("delete.signedOut") or a name in code ("photoPlace"). */
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z]+/).filter(Boolean);
const summing = (s: string) => words(s).filter((word) => SUMS_UP.test(word));

it('knows a word that sums up when it sees one', () => {
  for (const name of ['posts.score', 'trustBadge', 'firm-rating', 'complaints.count', '{n} complaints about this firm', 'Ranked 3rd']) expect(summing(name), name).not.toEqual([]);
  for (const name of ['posts.nav', 'photo.place', 'onStart', 'operator', '{n} likes']) expect(summing(name), name).toEqual([]);
  for (const word of ['{n}টি অভিযোগ', 'রেটিং', 'গড়ে {n}']) expect(word).toMatch(SUMS_UP_BN);
});

it('no word of the posts sums up what posts say', () => {
  for (const messages of [bn, en]) {
    for (const [key, message] of Object.entries(messages)) {
      expect(summing(key), key).toEqual([]);
      for (const said of typeof message === 'string' ? [message] : Object.values(message)) {
        expect(summing(said), key).toEqual([]);
        expect(said, key).not.toMatch(SUMS_UP_BN);
      }
    }
  }
});

it('no component of the posts is given a summary to show', () => {
  const folder = new URL('../../components/posts/', import.meta.url);
  const files = readdirSync(folder).filter((name) => /\.tsx?$/.test(name) && !name.includes('.test.'));
  const names = files.flatMap((file) => {
    const source = readFileSync(new URL(file, folder), 'utf8');
    // The fields of every interface and of every `{ … }: { … }` of a component's props, and the test ids.
    const fields = [...source.matchAll(/(?<=[{;,\n]\s*)(\w+)\??: /g)].map((m) => m[1]);
    const marked = [...source.matchAll(/data-[a-z-]+(?:="([^"]*)")?/g)].map((m) => m[0]);
    return [file.replace(/\.tsx?$/, ''), ...fields, ...marked].map((name) => ({ file, name }));
  });
  expect(names.map((n) => n.name)).toEqual(expect.arrayContaining(['PostCard', 'post', 'actions', 'cursor', 'data-testid="post-counts"']));
  expect(names.filter((n) => summing(n.name).length > 0)).toEqual([]);
});
