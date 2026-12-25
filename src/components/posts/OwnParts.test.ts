import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import { RULE_KEYS } from '@/lib/posts/rule-keys';
import { NOTICE_KINDS, POST_STATES, type NoticeView, type OwnItem, type PostItem } from '@/lib/posts/types';
import { OwnState, Told } from './OwnParts';

// What a member reads on "My page" of a post or a comment of their own (docs/specs/network-3-posts, C27,
// C36, C62; the words of §5): its state, and every kind of thing they can be told, in both languages.
// The page itself: e2e/net3-my-page.spec.ts.

const text = (markup: string) => markup.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const notice = (over: Partial<NoticeView> = {}): NoticeView => ({ id: '1', kind: 'removed', about: 'post', at: '2026-12-01T04:05:00.000Z', rule: null, note: null, fresh: false, ...over });
const page = { kind: 'work' as const, id: 'C-1', titleBn: 'পরীক্ষার সড়ক', titleEn: 'The test road', gone: false };
const own = (kind: OwnItem['kind'], over: Partial<OwnItem> = {}): OwnItem =>
  ({ id: 'x', at: '2026-12-01T04:05:00.000Z', state: 'public', rule: null, notices: [], ...(kind === 'post' ? { kind, post: {} as PostItem } : { kind, comment: { postId: 'y', page, body: '' } }), ...over }) as OwnItem;

const STATES = {
  bn: {
    post: {
      public: 'সবাই দেখতে পাচ্ছেন।',
      waiting: 'এই পোস্টটি একজন মডারেটর দেখার অপেক্ষায় আছে। এখন এটি শুধু আপনি ও মডারেটর দেখতে পাচ্ছেন।',
      hidden: 'এই পোস্টটি ঢেকে রাখা হয়েছে, যতক্ষণ না একজন মডারেটর দেখেন। এখন এটি শুধু আপনি ও মডারেটর দেখতে পাচ্ছেন।',
      removed: 'একজন মডারেটর এই পোস্টটি সরিয়ে দিয়েছেন।',
    },
    comment: {
      public: 'সবাই দেখতে পাচ্ছেন।',
      waiting: 'এই মন্তব্যটি একজন মডারেটর দেখার অপেক্ষায় আছে। এখন এটি শুধু আপনি ও মডারেটর দেখতে পাচ্ছেন।',
      hidden: 'এই মন্তব্যটি ঢেকে রাখা হয়েছে, যতক্ষণ না একজন মডারেটর দেখেন। এখন এটি শুধু আপনি ও মডারেটর দেখতে পাচ্ছেন।',
      removed: 'একজন মডারেটর এই মন্তব্যটি সরিয়ে দিয়েছেন।',
    },
  },
  en: {
    post: {
      public: 'Everybody can see it.',
      waiting: 'This post is waiting for a moderator to look. Only you and the moderator can see it now.',
      hidden: 'This post is hidden until a moderator looks. Only you and the moderator can see it now.',
      removed: 'A moderator has removed this post.',
    },
    comment: {
      public: 'Everybody can see it.',
      waiting: 'This comment is waiting for a moderator to look. Only you and the moderator can see it now.',
      hidden: 'This comment is hidden until a moderator looks. Only you and the moderator can see it now.',
      removed: 'A moderator has removed this comment.',
    },
  },
} as const;
/** SPEC §5, "To the author, removal asked". */
const ASKED = {
  bn: 'কেউ এই পোস্টটি সরাতে বলেছেন। একজন মডারেটর এক দিনের মধ্যে সিদ্ধান্ত দেবেন। আপনি মডারেটরকে একবার লিখতে পারেন।',
  en: 'Somebody has asked for this post to be removed. A moderator will decide within a day. You can write to the moderator once.',
};

describe.each(['bn', 'en'] as const)('one’s own post or comment (%s)', (lang) => {
  const t = translator(lang);
  const state = (item: OwnItem) => text(renderToStaticMarkup(createElement(OwnState, { item, t })));
  const told = (notices: NoticeView[], over: object = {}) => text(renderToStaticMarkup(createElement(Told, { notices, lang, t, ...over })));

  it.each(['post', 'comment'] as const)('says in words who can see a %s', (kind) => {
    for (const s of POST_STATES) expect(state(own(kind, { state: s }))).toBe(STATES[lang][kind][s]);
  });

  it('says by which rule it was removed, and that there was one where the key is not known', () => {
    const line = (rule: string | null) => state(own('post', { state: 'removed', rule })).replace(STATES[lang].post.removed, '').trim();
    const said = RULE_KEYS.map(line);
    expect(new Set(said).size, 'each rule has its own words').toBe(RULE_KEYS.length);
    for (const words of [...said, line('some_old_rule')]) {
      expect(words.startsWith(lang === 'bn' ? 'যে নিয়মে:' : 'The rule:'), words).toBe(true);
      expect(words, 'words, not the key').not.toMatch(/some_old_rule|posts\.\w|undefined/);
      // Being about an election is no reason (C49).
      expect(words).not.toMatch(/election|campaign|candidate|নির্বাচন|ভোট|প্রার্থী|প্রচার/i);
    }
    expect(line(null)).toBe('');
  });

  it('says that nobody sees a comment while its post is closed', () => {
    const closed = own('comment', { comment: { postId: 'y', page: null, body: 'x' } } as Partial<OwnItem>);
    expect(state(closed)).toBe(lang === 'bn' ? 'যে পোস্টে মন্তব্যটি করেছেন, সেটি এখন সবার জন্য খোলা নেই। তাই মন্তব্যটিও কেউ দেখছেন না।' : 'The post it stands under is not open to everybody now, so nobody sees this comment.');
    expect(state({ ...closed, state: 'hidden' } as OwnItem), 'its own state first').toBe(STATES[lang].comment.hidden);
  });

  it('has words of its own for every kind of notice, about a post and about a comment', () => {
    const all: string[] = [];
    for (const about of ['post', 'comment'] as const) {
      for (const kind of NOTICE_KINDS) {
        if (kind === 'blurred' && about === 'comment') continue; // a comment has no photo
        const line = told([notice({ kind, about })]);
        expect(line, `${kind} ${about}`).not.toMatch(/posts\.\w|undefined|\{/);
        expect(line, `${kind} ${about}`).toMatch(lang === 'bn' ? (about === 'post' ? /পোস্ট/ : /মন্তব্য/) : about === 'post' ? /\bpost\b/ : /\bcomment\b/);
        all.push(line);
      }
    }
    expect(new Set(all).size).toBe(all.length);
    expect(told([notice({ kind: 'removal_asked' })])).toContain(ASKED[lang]);
  });

  it('says when, by which rule, and what the moderator wrote, as they wrote it', () => {
    const line = told([notice({ rule: 'private', note: '<b>একটি</b> ফোন নম্বর ছিল।' })]);
    expect(line).toMatch(lang === 'bn' ? /১ ডিসেম্বর ২০২৬/ : /1 December 2026/);
    expect(line).toContain(t('posts.rule.private'));
    expect(line).toContain('&lt;b&gt;একটি&lt;/b&gt; ফোন নম্বর ছিল।');
    // The state above it names the rule already.
    expect(told([notice({ rule: 'private' })], { said: 'private' })).not.toContain(t('posts.rule.private'));
    expect(told([notice({ rule: 'hate' })], { said: 'private' })).toContain(t('posts.rule.hate'));
  });

  it('tells whoever reported it what was decided', () => {
    const kept = told([notice({ kind: 'report_decided' })]);
    const removed = told([notice({ kind: 'report_decided', rule: 'hate' })]);
    expect(kept).toContain(lang === 'bn' ? 'রেখে দিয়েছেন' : 'kept it');
    expect(removed).toContain(lang === 'bn' ? 'সরিয়ে দিয়েছেন' : 'removed it');
    expect(removed).toContain(t('posts.rule.hate'));
  });

  it('marks what is new', () => {
    const mark = lang === 'bn' ? 'নতুন' : 'New';
    expect(told([notice({ fresh: true })])).toContain(mark);
    expect(told([notice()])).not.toContain(mark);
  });
});
