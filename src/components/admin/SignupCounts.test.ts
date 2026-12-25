import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SignupCounts } from '@/lib/auth/counts';
import { formatCount, formatTaka } from '@/lib/format';
import { translator } from '@/lib/i18n/messages';
import { SignupCountsView } from './SignupCounts';

// The console's sign-up card (SPEC B23) from made-up counts: what it shows and in what order, with
// no database. The numbers themselves are proved against deshmap_test in counts.int.test.ts.
const counts = (over: Partial<SignupCounts> = {}): SignupCounts => ({
  accounts: { mobile: { today: 4, total: 31 }, email: { today: 2, total: 1207 }, facebook: { today: 0, total: 9 }, passkey: { today: 1, total: 3 } },
  sends: [
    { way: 'mobile', transport: 'screen', kind: 'preview', today: 7, total: 140 },
    { way: 'email', transport: 'postmark', kind: 'real', today: 5, total: 2345 },
  ],
  stops: [
    { way: 'mobile', transport: 'screen', sentToday: 7, max: 5000, stopped: false },
    { way: 'email', transport: 'postmark', sentToday: 5, max: 20000, stopped: false },
  ],
  preview: ['mobile'],
  troubles: [],
  ...over,
});
const render = (c: SignupCounts, lang: 'bn' | 'en') => renderToStaticMarkup(createElement(SignupCountsView, { counts: c, t: translator(lang), lang }));
const cell = (html: string, row: string, col: string) => {
  const tr = html.match(new RegExp(`<tr[^>]*${row}[^>]*>([\\s\\S]*?)</tr>`))?.[1] ?? '';
  return tr.match(new RegExp(`data-col="${col}"[^>]*>([^<]*)<`))?.[1];
};

describe.each(['bn', 'en'] as const)('the sign-up card (%s)', (lang) => {
  const html = render(counts(), lang);
  const t = translator(lang);

  it('shows accounts made by each way, today and in all, in the page’s digits', () => {
    expect(cell(html, 'data-way="email"', 'today')).toBe(formatCount(2, lang));
    expect(cell(html, 'data-way="email"', 'total')).toBe(formatCount(1207, lang));
    expect(cell(html, 'data-way="passkey"', 'total')).toBe(formatCount(3, lang));
  });

  it('shows codes per sender, today and in all, and each way against its daily stop', () => {
    expect(cell(html, 'data-transport="postmark"', 'today')).toBe(formatCount(5, lang));
    expect(cell(html, 'data-transport="postmark"', 'total')).toBe(formatCount(2345, lang));
    expect(cell(html, 'data-transport="screen"', 'total')).toBe(formatCount(140, lang));
    expect(html).toContain(t('admin.signup.ofMax', { n: formatCount(7, lang), max: formatCount(5000, lang) }));
    expect(html).toContain(t('admin.signup.kind.preview'));
  });

  it('says first that the preview sender is on, then a stop that is reached', () => {
    const stopped = render(counts({ stops: [{ way: 'email', transport: 'postmark', sentToday: 20000, max: 20000, stopped: true }, counts().stops[0]] }), lang);
    const notices = [...stopped.matchAll(/<li[^>]*data-kind="(\w+)"/g)].map((m) => m[1]);
    expect(notices).toEqual(['preview', 'stopped']);
    expect(stopped.indexOf('data-kind="preview"')).toBeLessThan(stopped.indexOf('data-testid="signup-accounts"'));
    expect(render(counts({ preview: [], sends: [] }), lang)).not.toContain('signup-notices');
  });

  it('says what the text sender reported, after the preview line: balance, key, and sends not known', () => {
    const way = t('admin.signup.codeWay.mobile');
    const troubled = render(
      counts({
        troubles: [
          { way: 'mobile', transport: 'alphasms', reason: 'balance_low', balance: 150, min: 200 },
          { way: 'mobile', transport: 'alphasms', reason: 'not_known', count: 4 },
        ],
      }),
      lang,
    );
    expect([...troubled.matchAll(/<li[^>]*data-kind="(\w+)"/g)].map((m) => m[1])).toEqual(['preview', 'trouble', 'trouble']);
    expect(troubled).toContain(t('admin.signup.trouble.balanceLow', { way, balance: formatTaka(150, lang), min: formatTaka(200, lang) }));
    expect(troubled).toContain(t('admin.signup.trouble.notKnown', { way, n: 4 }));
    expect(troubled).toContain('data-reason="balance_low"');
    for (const reason of ['not_authorised', 'balance_not_known'] as const) {
      const one = render(counts({ preview: [], troubles: [{ way: 'mobile', transport: 'alphasms', reason }] }), lang);
      const key = reason === 'not_authorised' ? 'admin.signup.trouble.notAuthorised' : 'admin.signup.trouble.balanceNotKnown';
      expect(one).toContain(t(key, { way }));
      expect(one).toContain('border-st-overdue');
    }
  });

  it('writes the not-known count in the page’s digits, through formatCount, one and many in their own words (C15 item 16)', () => {
    for (const count of [1, 2, 12345]) {
      const html = render(counts({ preview: [], troubles: [{ way: 'email', transport: 'postmark', reason: 'not_known', count }] }), lang);
      const line = html.match(/<li[^>]*data-kind="trouble"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '';
      expect(line, String(count)).toContain(formatCount(count, lang));
      if (lang === 'bn') expect(line).not.toMatch(/[0-9]/);
      if (lang === 'en') expect(line).toContain(count === 1 ? `${formatCount(count, lang)} code today` : `${formatCount(count, lang)} codes today`);
    }
  });

  it('says once, on the card, how a deleted account’s items look', () => {
    expect(html.split(t('admin.signup.deletedNote')).length).toBe(2);
  });

  it('holds numbers only: no address, number or coordinate', () => {
    expect(html).not.toContain('@');
    expect(html).not.toMatch(/\d{11}|[০-৯]{11}/);
    expect(html).not.toMatch(/\d{1,3}\.\d{4,}/);
  });
});
