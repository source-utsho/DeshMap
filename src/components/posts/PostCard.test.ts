import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import type { PostItem, PostPhotoView } from '@/lib/posts/types';
import { initial, PostCard, type PostCardProps } from './PostCard';

// One post as everybody reads it (docs/specs/network-3-posts, C12, C13, C21, C22, C30; the words of
// §5), drawn without a browser. What a tap does, and the look of it: e2e/net3-post-card.spec.ts.

const ID = '00000000-0000-4000-8000-000000000001';
const photo = (n: number, over: Partial<PostPhotoView> = {}): PostPhotoView => ({
  id: `00000000-0000-4000-8000-00000000010${n}`,
  v: 'ab12',
  width: 1600,
  height: 1200,
  thumbWidth: 480,
  thumbHeight: 360,
  tag: null,
  placeBn: 'পরীক্ষা উপজেলা',
  placeEn: 'Test Upazila',
  rough: true,
  atSite: false,
  ...over,
});
const post = (over: Partial<PostItem> = {}): PostItem => ({
  id: ID,
  page: { kind: 'work', id: 'C-1', titleBn: 'পরীক্ষার সড়ক', titleEn: 'The test road', gone: false },
  name: 'রিনা পরীক্ষা',
  mark: 3,
  at: '2026-12-01T04:05:00.000Z',
  body: 'এক\nদুই',
  state: 'public',
  stageThen: null,
  planStaleThen: false,
  photos: [],
  likes: 0,
  comments: 0,
  mine: false,
  liked: false,
  readAt: 0,
  strip: { kind: 'work', href: '/w/C-1', stage: 'completed', workType: 'road' },
  ...over,
});

const draw = (item: PostItem, lang: 'bn' | 'en' = 'bn', more: Partial<PostCardProps> = {}) => renderToStaticMarkup(createElement(PostCard, { post: item, lang, t: translator(lang), ...more }));
const text = (markup: string) => markup.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
/** The markup of the one element with this test id, up to the end of the card. */
const from = (markup: string, id: string) => (markup.includes(`data-testid="${id}"`) ? markup.slice(markup.lastIndexOf('<', markup.indexOf(`data-testid="${id}"`))) : null);

describe.each(['bn', 'en'] as const)('a post (%s)', (lang) => {
  const t = translator(lang);

  it('says who, when, for which page, the words, what the record says, and the counts', () => {
    const markup = draw(post({ likes: 2, comments: 1 }), lang);
    expect(text(markup)).toBe(
      lang === 'bn'
        ? 'র রিনা পরীক্ষা ১ ডিসেম্বর ২০২৬, সকাল ১০:০৫ যে পাতার জন্য পোস্ট: পরীক্ষার সড়ক এক দুই নথিতে: কাজ শেষ রাস্তা ২টি লাইক ১টি মন্তব্য'
        : 'র রিনা পরীক্ষা 1 December 2026, 10:05 am Posted on the page: The test road এক দুই In the record: Completed Road 2 likes 1 comment',
    );
    expect(markup).toContain('<time dateTime="2026-12-01T04:05:00.000Z"');
    expect(markup).toMatch(/<h3[^>]*>রিনা পরীক্ষা<\/h3>/);
    expect(markup).toContain(`aria-label="${lang === 'bn' ? 'পোস্ট করেছেন রিনা পরীক্ষা' : 'Post by রিনা পরীক্ষা'}"`);
  });

  it('by someone who has left: “A citizen”, without a colour', () => {
    const markup = draw(post({ name: null, mark: null }), lang);
    expect(text(markup)).toMatch(lang === 'bn' ? /^একজন নাগরিক / : /^A citizen /);
    expect(markup).not.toContain('--mark-');
  });

  it('for a page that has left the data: its old name and one line, both plain text', () => {
    const page = { kind: 'office', id: '7', titleBn: 'পুরোনো অফিস', titleEn: 'The old office', gone: true } as const;
    for (const here of [undefined, { kind: 'office', id: '7' }] as const) {
      const markup = draw(post({ page, strip: null }), lang, { here });
      expect(text(markup)).toContain(lang === 'bn' ? 'পুরোনো অফিস' : 'The old office');
      expect(text(markup)).toContain(lang === 'bn' ? 'এই পাতাটি এখন আর নথিতে নেই।' : 'This page is no longer in the record.');
      expect(markup).not.toContain('<a ');
    }
  });

  it('where the photos were taken: one line for all of them, or one under each', () => {
    const [place, site] = [t('posts.photo.place', { place: lang === 'bn' ? 'পরীক্ষা উপজেলা' : 'Test Upazila' }), t('posts.photo.site')];
    const lines = (photos: PostPhotoView[]) => [...draw(post({ photos }), lang).matchAll(/data-testid="post-photo-place">([^<]*)</g)].map((m) => m[1]);
    expect(lines([photo(1), photo(2)])).toEqual([place]);
    expect(lines([photo(1), photo(2, { atSite: true })])).toEqual([place, site]);
    expect(lines([photo(1, { atSite: true })])).toEqual([site]);
    // A place that is no longer in the data is not named, and nothing is made up in its stead.
    expect(lines([photo(1, { placeBn: null, placeEn: null })])).toEqual([]);
    expect(lines([photo(1), photo(2, { placeBn: null, placeEn: null })])).toEqual([place]);
  });
});

it('names the page only away from it', () => {
  expect(from(draw(post()), 'post-page')).toMatch(/^<a [^>]*href="\/w\/C-1"/);
  expect(from(draw(post(), 'bn', { here: { kind: 'work', id: 'C-1' } }), 'post-page')).toBeNull();
  // An office and a firm may have the same number.
  expect(from(draw(post(), 'bn', { here: { kind: 'firm', id: 'C-1' } }), 'post-page')).not.toBeNull();
  expect(from(draw(post(), 'bn', { here: { kind: 'work', id: 'C-2' } }), 'post-page')).not.toBeNull();
});

it('a note stands under the name of its page, not by the member’s: nobody follows a member', () => {
  const markup = draw(post(), 'en', { note: createElement('span', { 'data-testid': 'note' }, 'You follow') });
  const at = (id: string) => markup.indexOf(`data-testid="${id}"`);
  expect(at('post-page')).toBeGreaterThan(at('post-time'));
  expect(at('note')).toBeGreaterThan(at('post-page'));
  expect(at('note')).toBeLessThan(at('post-body'));
  expect(draw(post(), 'en', { note: false })).toBe(draw(post(), 'en'));
});

it('the words are text and nothing else: no tag, no link, their lines kept', () => {
  const markup = from(draw(post({ body: 'দেখুন https://example.com ও <b onclick="x()">এটা</b>\n\nশেষ', strip: null, page: { ...post().page, gone: true } })), 'post-body')!;
  expect(markup).toContain('>দেখুন https://example.com ও &lt;b onclick=&quot;x()&quot;&gt;এটা&lt;/b&gt;\n\nশেষ</p>');
  expect(markup).toMatch(/^<p [^>]*class="[^"]*whitespace-pre-line/);
  expect(markup).not.toContain('<a ');
});

it('a post of photos alone has no empty line for its words (C3)', () => {
  const markup = draw(post({ body: '', photos: [photo(1)] }));
  expect(from(markup, 'post-body')).toBeNull();
  expect(from(markup, 'post-photos')).not.toBeNull();
});

it('the name is no link, and its mark says nothing to a screen reader', () => {
  const markup = draw(post(), 'en', { here: { kind: 'work', id: 'C-1' } });
  expect(from(markup, 'post-mark')).toMatch(/^<span aria-hidden="true"[^>]*style="background-color:var\(--mark-3\)">র<\/span>/);
  // The strip is the only link of a card in the server's HTML.
  expect(markup.match(/<a /g)).toHaveLength(1);
  expect(markup.indexOf('<a ')).toBeGreaterThan(markup.indexOf('</h3>'));
});

it.each([
  ['রিনা', 'র'],
  ['ক্ষণিকা', 'ক'],
  ['rahim', 'R'],
  ['🌿 সবুজ', 'স'],
  ['«৭১» দল', '৭'],
  ['❤️', ''],
])('the letter of “%s” is “%s”', (name, letter) => {
  expect(initial(name)).toBe(letter);
});

it('each photo has a size, says what is known of it, and leads to the post’s address', () => {
  const markup = draw(post({ photos: [photo(1, { tag: 'before' }), photo(2), photo(3, { placeEn: null })] }), 'en');
  const images = [...markup.matchAll(/<a [^>]*href="([^"]*)"[^>]*><img ([^>]*)\/>/g)].map(([, href, attributes]) => ({ href, attributes }));
  expect(images).toHaveLength(3);
  images.forEach(({ href, attributes }, i) => {
    expect(href).toBe(`/p/${ID}`);
    expect(attributes).toMatch(/width="480" height="360"/);
    expect(attributes).toContain(`src="/api/posts/photo/${photo(i + 1).id}?v=ab12&amp;size=thumb"`);
  });
  expect(images[0].attributes).toContain('alt="Photo 1/3 by রিনা পরীক্ষা. Taken in Test Upazila, by the phone’s position"');
  expect(images[2].attributes).toContain('alt="Photo 3/3 by রিনা পরীক্ষা"');
  expect(markup).toContain('>Before the work<');
});

describe.each(['bn', 'en'] as const)('at its own address, whole (%s)', (lang) => {
  const says = lang === 'bn' ? 'নথি যা বলে তা-ই দেখানো হলো। কেন দেরি বা কার দোষ, নথি তা বলে না।' : 'This is what the record says. The record does not say why it is late or who is at fault.';

  it('its name is the heading of the page, and under the strip stands what a record can say (C23, §5)', () => {
    const markup = draw(post({ comments: 1 }), lang, { whole: true });
    expect(markup).toMatch(/<h1[^>]*>রিনা পরীক্ষা<\/h1>/);
    expect(markup).not.toMatch(/<h[2-6]/);
    const strip = text(from(markup, 'record-strip')!);
    expect(strip).toBe(lang === 'bn' ? `নথিতে: কাজ শেষ রাস্তা ${says} ১টি মন্তব্য` : `In the record: Completed Road ${says} 1 comment`);
  });

  it('without a strip there is no such line, and in a list there never is (C30)', () => {
    const gone = post({ strip: null, page: { kind: 'work', id: 'C-1', titleBn: 'পরীক্ষার সড়ক', titleEn: 'The test road', gone: true } });
    expect(text(draw(gone, lang, { whole: true }))).not.toContain(says);
    expect(text(draw(gone, lang, { whole: true }))).toContain(lang === 'bn' ? 'এই পাতাটি এখন আর নথিতে নেই।' : 'This page is no longer in the record.');
    expect(text(draw(post(), lang))).not.toContain(says);
  });

  it('its photos are the large copies in their own shape, each with where it was taken, and lead nowhere', () => {
    const photos = [photo(1), photo(2, { atSite: true, rough: false, tag: 'after' }), photo(3, { placeBn: null, placeEn: null, width: 900 })];
    const markup = draw(post({ photos }), lang, { whole: true });
    const images = markup.match(/<img[^>]*>/g)!;
    expect(images).toHaveLength(3);
    for (const [i, image] of images.entries()) {
      expect(image).toContain(`src="/api/posts/photo/${photos[i]!.id}?v=ab12"`);
      expect(image).toContain(`width="${photos[i]!.width}" height="1200"`);
      expect(image).toContain(`loading="${i === 0 ? 'eager' : 'lazy'}"`);
    }
    // The place is read once, under the photo, and not in its name too.
    expect(images[0]).toContain(lang === 'bn' ? 'alt="ছবি ১/৩, তুলেছেন রিনা পরীক্ষা"' : 'alt="Photo 1/3 by রিনা পরীক্ষা"');
    const captions = [...markup.matchAll(/<figure[\s\S]*?<\/figure>/g)].map(([figure]) => text(figure!));
    expect(captions).toEqual(
      lang === 'bn'
        ? ['তোলার জায়গা: পরীক্ষা উপজেলা, ফোনের অবস্থান অনুযায়ী', 'কাজ শেষে কাজের জায়গায় তোলা, ফোনের অবস্থান অনুযায়ী', '']
        : ['Taken in Test Upazila, by the phone’s position', 'After the work Taken at the work’s site, by the phone’s position', ''],
    );
    expect(markup).not.toContain('href="/p/');
  });

  it('two photos of one place say so under each', () => {
    const markup = draw(post({ photos: [photo(1), photo(2)] }), lang, { whole: true });
    expect(markup.match(/data-testid="post-photo-place"/g)).toHaveLength(2);
  });
});

it('the two slots take the place of nothing and of the plain counts', () => {
  expect(text(draw(post()))).toMatch(/রাস্তা এখনো মন্তব্য নেই$/); // no likes are not counted (C32)
  expect(draw(post())).not.toMatch(/<button|<a [^>]*href="\/p\//);
  const filled = text(draw(post({ likes: 5 }), 'bn', { menu: 'MENU', actions: 'ACTIONS' }));
  expect(filled).toContain('MENU');
  expect(filled).toMatch(/ACTIONS$/);
  expect(filled).not.toContain('লাইক');
});

/* ───────────── what a card brings with it ───────────── */

/** Every file of ours that a file needs when it runs; `import type` needs none. */
function reach(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, name] of readFileSync(file, 'utf8').matchAll(/^(?:import|export) (?!type )(?:[^;'"]*? from )?'([^']+)'/gm)) {
    const at = name.startsWith('@/') ? join(resolve(dirname(fileURLToPath(import.meta.url)), '../..'), name.slice(2)) : name.startsWith('.') ? join(dirname(file), name) : null;
    const found = at && [at, `${at}.ts`, `${at}.tsx`, join(at, 'index.ts'), join(at, 'index.tsx')].find((path) => /\.tsx?$/.test(path) && existsSync(path));
    if (at && !found && !name.endsWith('.css')) throw new Error(`${file} needs ${name}, which was not found`);
    if (found) reach(found, seen);
  }
  return seen;
}

it('brings no client component, no hook and nothing of the server’s: on `/` the first feed is server HTML', () => {
  const files = [...reach(fileURLToPath(new URL('./PostCard.tsx', import.meta.url)))];
  expect(files.map((file) => file.split('/').at(-1))).toEqual(expect.arrayContaining(['RecordStrip.tsx', 'facts.tsx', 'StageChip.tsx', 'paths.ts']));
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    expect(source, file).not.toMatch(/^\s*'use client'/m);
    expect(source, file).not.toMatch(/^import 'server-only'/m);
    if (file.endsWith('.tsx')) expect(source, file).not.toMatch(/\buse[A-Z]\w*\(/);
  }
});
