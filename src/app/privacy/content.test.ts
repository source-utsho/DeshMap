import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LegalSection } from '@/components/legal/LegalDoc';
import { formatDuration, formatNumber } from '@/lib/format';
import { CODE_FACTS, KEPT, ON_DELETE, cookiesListed, sendingServices } from '@/lib/legal/facts';
import { legalParts } from '@/lib/legal/text';
import { termsContent } from '../terms/content';
import { privacyContent } from './content';

// Both legal pages, in both languages: the same parts in the same order, English with no Bangla in
// it, every link to a page that exists, and a row of words for every cookie the site sets.
const BANGLA = /[ঀ-৿]/;
const texts = (sections: LegalSection[]) => sections.flatMap((s) => [s.title, ...s.body.flatMap((b) => (typeof b === 'string' ? [b] : 'list' in b ? b.list : []))]);
const pages = { privacy: privacyContent, terms: termsContent };
// Each page with sign-up off (as today) and on (network step 2).
const cases = Object.entries(pages).flatMap(([name, content]) => [false, true].map((signup) => [`${name}, sign-up ${signup ? 'on' : 'off'}`, content, signup] as const));

describe.each(cases)('/%s words', (_, content, signup) => {
  const bn = content('bn', signup);
  const en = content('en', signup);

  it('has the same parts in both languages', () => {
    expect(bn.sections.map((s) => s.id)).toEqual(en.sections.map((s) => s.id));
    bn.sections.forEach((s, i) => expect(s.body.length).toBe(en.sections[i].body.length));
  });

  it('keeps English free of Bangla, and Bangla in Bangla digits', () => {
    for (const line of [en.lead, en.checked, ...texts(en.sections)]) expect(line).not.toMatch(BANGLA);
    expect(bn.checked).not.toMatch(/[0-9]/);
    for (const line of texts(bn.sections)) expect(line, line).not.toMatch(/এখনও|ম্যাপ(?<!দেশম্যাপ)/u);
  });

  it('links only to pages that exist', () => {
    const hrefs = [...texts(bn.sections), ...texts(en.sections)].flatMap((line) => legalParts(line).flatMap((p) => (p.kind === 'link' ? [p.href] : [])));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of new Set(hrefs)) {
      const path = href.split('#')[0];
      expect(existsSync(new URL(`../${path.slice(1)}/page.tsx`, import.meta.url)), href).toBe(true);
    }
  });
});

describe('/privacy cookies', () => {
  it('has words for every cookie, in both languages', () => {
    for (const lang of ['bn', 'en'] as const) {
      const rows = privacyContent(lang).cookies.rows;
      // Every cookie that can be listed: with sign-up on, the join proof too.
      expect(Object.keys(rows).sort()).toEqual(cookiesListed(true).map((c) => c.key).sort());
      expect(Object.values(rows).every((w) => w.length > 10)).toBe(true);
    }
  });

  it('places the cookie list in the cookies part', () => {
    const part = privacyContent('en').sections.find((s) => s.id === 'cookies');
    expect(part?.body).toContainEqual({ slot: 'cookies' });
  });
});

// Network step 2 (card C13, SPEC B24): what the pages say about signing up, only while sign-up is on.
const PRIVACY_OFF = ['reading', 'position', 'photos', 'sending', 'device', 'limits', 'follow', 'corrections', 'kept', 'cookies', 'others', 'remove'];
const PRIVACY_ON = ['reading', 'position', 'photos', 'sending', 'account', 'codes', 'facebook', 'device', 'limits', 'follow', 'corrections', 'kept', 'cookies', 'others', 'delete-account', 'remove'];
const all = (sections: LegalSection[]) => texts(sections).join('\n');
const part = (sections: LegalSection[], id: string) => {
  const s = sections.find((x) => x.id === id);
  if (!s) throw new Error(`no part ${id}`);
  return texts([s]).join('\n');
};
const lists = (sections: LegalSection[], id: string) => (sections.find((x) => x.id === id)?.body ?? []).flatMap((b) => (typeof b === 'object' && 'list' in b ? [b.list] : []));

describe('/privacy with sign-up off', () => {
  it('is the page as before the step', () => {
    for (const lang of ['bn', 'en'] as const) expect(privacyContent(lang, false).sections.map((s) => s.id)).toEqual(PRIVACY_OFF);
    expect(all(privacyContent('en', false).sections)).not.toMatch(/delete-account|Facebook sign-in|sign-in code/i);
  });
});

describe('/privacy with sign-up on', () => {
  const en = privacyContent('en', true);
  const bn = privacyContent('bn', true);
  const off = privacyContent('en', false);

  it('has the sign-up parts, and #delete-account, in both languages', () => {
    expect(en.sections.map((s) => s.id)).toEqual(PRIVACY_ON);
    expect(bn.sections.map((s) => s.id)).toEqual(PRIVACY_ON);
  });

  it('says what is asked, that it is kept locked and why, and that nobody is shown it', () => {
    const account = part(en.sections, 'account');
    expect(account).toMatch(/Bangladesh mobile number/);
    expect(account).toMatch(/email address/);
    expect(account).toMatch(/Facebook/);
    expect(account).toMatch(/Any one is enough/);
    expect(account).toMatch(/\*\*locked\*\*/);
    expect(account).toMatch(/secret key that is kept apart from the database/);
    expect(account).toMatch(/to send you sign-in codes/);
    expect(account).toMatch(/Nobody else is shown your number, email address or Facebook identity/);
    expect(account).toMatch(/not the moderators/);
    const bnAccount = part(bn.sections, 'account');
    expect(bnAccount).toMatch(/তালাবদ্ধ/);
    expect(bnAccount).toMatch(/কাউকে দেখানো হয় না/);
  });

  it('says what the sending services see, for the one message, by the names the code uses', () => {
    const codes = part(en.sections, 'codes');
    for (const name of [...sendingServices('email'), ...sendingServices('mobile')]) {
      expect(codes).toContain(name);
      expect(part(bn.sections, 'codes')).toContain(name);
    }
    expect(codes).toMatch(/for that one message/);
    expect(codes).toContain(`${CODE_FACTS.digits} digits`);
    expect(codes).toContain(formatDuration(CODE_FACTS.validSec, 'en'));
    expect(codes).toContain(`${CODE_FACTS.tries} tries`);
    expect(part(bn.sections, 'codes')).toContain(formatDuration(CODE_FACTS.validSec, 'bn'));
    expect(part(bn.sections, 'codes')).toContain(formatNumber(CODE_FACTS.tries, 'bn'));
    expect(part(en.sections, 'others')).toMatch(/Postmark/);
  });

  it('says Facebook gives only the id for this app, kept locked; no email, name or picture', () => {
    const fb = part(en.sections, 'facebook');
    expect(fb).toMatch(/asks Facebook for no email/);
    expect(fb).toMatch(/name, picture/);
    expect(fb).toMatch(/only the number Facebook gives you for DeshMap alone/);
    expect(fb).toMatch(/locked/);
    expect(fb).toMatch(/access token/);
    expect(fb).toContain('[Deleting your account](/privacy#delete-account)');
  });

  it('says how to delete the account, one line for each thing deletion does', () => {
    for (const c of [en, bn]) {
      const [deleted, stays] = lists(c.sections, 'delete-account');
      expect(deleted).toHaveLength(ON_DELETE.deleted.length + ON_DELETE.withdrawn.length);
      expect(stays).toHaveLength(ON_DELETE.stays.length);
      expect(new Set([...deleted, ...stays]).size).toBe(deleted.length + stays.length);
    }
    const del = part(en.sections, 'delete-account');
    expect(del).toContain('[My page](/me)');
    expect(del).toContain('**Delete account**');
    expect(del).toMatch(/correction requests/i);
    expect(del).toMatch(/alerts/i);
    expect(del).toMatch(/Approved photos and reports stay/);
    expect(del).toContain(formatDuration(KEPT.backupSec, 'en'));
    expect(part(bn.sections, 'delete-account')).toContain('**অ্যাকাউন্ট মুছুন**');
  });

  it('says nothing that sign-up makes untrue', () => {
    const text = all(en.sections);
    expect(text).not.toMatch(/No phone number or e-mail is asked for/);
    expect(text).not.toMatch(/DeshMap does not ask for them/);
    expect(text).not.toMatch(/DeshMap keeps no contact details/);
    const bnText = all(bn.sections);
    expect(bnText).not.toMatch(/ফোন নম্বর বা ই-মেইল চাওয়া হয় না/);
    expect(bnText).not.toMatch(/দেশম্যাপ এগুলো চায়ও না/);
    expect(bnText).not.toMatch(/যোগাযোগের কোনো ঠিকানা রাখে না/);
    expect(part(en.sections, 'remove')).toContain('/privacy#delete-account');
  });

  it('keeps every part of the page as it was, the position part in full', () => {
    for (const s of off.sections) {
      const now = en.sections.find((x) => x.id === s.id);
      expect(now, s.id).toBeDefined();
    }
    // Card C8 writes the member’s position into the position part; nothing of the part is lost here.
    for (const line of texts([off.sections.find((s) => s.id === 'position')!])) expect(part(en.sections, 'position')).toContain(line);
  });

  it('states no legal compliance and no accusation', () => {
    for (const c of [en, termsContent('en', true)]) expect(all(c.sections)).not.toMatch(/complian|comply|GDPR|lawful|certif|guarantee that your data/i);
  });
});

describe('/terms with sign-up on', () => {
  it('has the account part in both languages, linking to #delete-account', () => {
    for (const lang of ['bn', 'en'] as const) {
      const ids = termsContent(lang, true).sections.map((s) => s.id);
      expect(ids).toContain('account');
      expect(termsContent(lang, false).sections.map((s) => s.id)).not.toContain('account');
      expect(part(termsContent(lang, true).sections, 'account')).toContain('/privacy#delete-account');
    }
    expect(part(termsContent('en', true).sections, 'account')).toMatch(/never asks for a code by phone/);
  });
});

describe('/privacy, a member’s position (network step 2, B32)', () => {
  const positionLines = (lang: 'bn' | 'en', signup: boolean) => texts(privacyContent(lang, signup).sections.filter((s) => s.id === 'position'));
  it('says what is kept only while sign-up is switched on', () => {
    expect(positionLines('en', true).some((l) => l.includes('**Where I am now**') && l.includes('only the latest one, locked'))).toBe(true);
    expect(positionLines('bn', true).some((l) => l.includes('**আমি এখন যেখানে আছি**'))).toBe(true);
    expect(positionLines('en', false).some((l) => l.includes('Where I am now'))).toBe(false);
    expect(positionLines('bn', false).some((l) => l.includes('আমি এখন যেখানে আছি'))).toBe(false);
    for (const lang of ['bn', 'en'] as const) expect(positionLines(lang, true)).toHaveLength(positionLines(lang, false).length + 1);
  });
});
