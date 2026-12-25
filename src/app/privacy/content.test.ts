import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LegalSection } from '@/components/legal/LegalDoc';
import { formatDuration, formatNumber } from '@/lib/format';
import { checkPublicName } from '@/lib/contrib/rules';
import { t } from '@/lib/i18n/messages';
import { CODE_FACTS, KEPT, ON_DELETE, SENDING_SERVICES, cookiesListed, type SignupSetup } from '@/lib/legal/facts';
import { legalParts } from '@/lib/legal/text';
import { termsContent } from '../terms/content';
import { privacyContent } from './content';

// Both legal pages, in both languages: the same parts in the same order, English with no Bangla in
// it, every link to a page that exists, and a row of words for every cookie the site sets.
const BANGLA = /[ঀ-৿]/;
const texts = (sections: LegalSection[]) => sections.flatMap((s) => [s.title, ...s.body.flatMap((b) => (typeof b === 'string' ? [b] : 'list' in b ? b.list : []))]);
// Every way set up with a real sender; the tests below also try a preview sender and no Facebook.
const FULL: SignupSetup = { email: { kind: 'service', name: 'Postmark' }, mobile: { kind: 'service', name: 'Alpha SMS' }, facebook: true };
const pages = { privacy: (lang: 'bn' | 'en', signup: boolean) => privacyContent(lang, signup, FULL), terms: termsContent };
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
      const rows = privacyContent(lang, true, FULL).cookies.rows;
      // Every cookie that can be listed: with sign-up on, the join proof too.
      expect(Object.keys(rows).sort()).toEqual(cookiesListed(true).map((c) => c.key).sort());
      expect(Object.values(rows).every((w) => w.length > 10)).toBe(true);
    }
  });

  it('places the cookie list in the cookies part', () => {
    const part = privacyContent('en', true, FULL).sections.find((s) => s.id === 'cookies');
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
const hash = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
// What the page shows with sign-up off: every part, and the rows of the cookies listed then.
const shownOff = (lang: 'bn' | 'en') => {
  const c = privacyContent(lang, false, FULL);
  return { ...c, cookies: { ...c.cookies, rows: Object.fromEntries(cookiesListed(false).map((k) => [k.key, c.cookies.rows[k.key]])) } };
};
// Two set-ups the review asked for: a real email sender with the preview for mobile, and the reverse.
const EMAIL_REAL: SignupSetup = { email: { kind: 'service', name: 'Postmark' }, mobile: { kind: 'screen' }, facebook: true };
const MOBILE_REAL: SignupSetup = { email: { kind: 'screen' }, mobile: { kind: 'service', name: 'Alpha SMS' }, facebook: false };
const SERVICE_NAMES = Object.values(SENDING_SERVICES).map((s) => s.name);

describe('/privacy and /terms with sign-up off', () => {
  it('are the pages as before the step, word for word', () => {
    for (const lang of ['bn', 'en'] as const) expect(privacyContent(lang, false, FULL).sections.map((s) => s.id)).toEqual(PRIVACY_OFF);
    expect(all(privacyContent('en', false, FULL).sections)).not.toMatch(/delete-account|Facebook sign-in|sign-in code/i);
    // Hashes of the pages as they were on main before card C13; the set-up does not reach them.
    expect(hash(shownOff('bn'))).toBe('1726ba45414d9f7b4aafad782eefdc9cad6d32b4b1ec3ffdcfc16fc7d7677607');
    expect(hash(shownOff('en'))).toBe('1408bfea84bd4c0c00aa74bcb4de8b6a24f4072131ab481c8d880eeccd4554bd');
    expect(hash(termsContent('bn', false))).toBe('356d409185d4dd3fe046f66950f515840f85a7d09ac8886f0a07d42b38a458eb');
    expect(hash(termsContent('en', false))).toBe('ed2d5e201eebf460d891867c896d4cfc16004763f0ffc26962e4b298b605e97c');
    for (const lang of ['bn', 'en'] as const) {
      expect(privacyContent(lang, false, EMAIL_REAL).notice).toBeUndefined();
      expect(termsContent(lang, false).notice).toBeUndefined();
    }
  });
});

describe('/privacy and /terms say the wording is not final, only while sign-up is on', () => {
  it.each(['bn', 'en'] as const)('%s', (lang) => {
    for (const c of [privacyContent(lang, true, FULL), termsContent(lang, true)]) {
      expect(c.notice).toBeDefined();
      expect(c.notice).toMatch(lang === 'en' ? /not final.*lawyer’s review is still to come/ : /চূড়ান্ত নয়.*আইনজীবীর পর্যালোচনা এখনো বাকি/);
    }
  });
});

describe('/privacy with sign-up on', () => {
  const en = privacyContent('en', true, FULL);
  const bn = privacyContent('bn', true, FULL);
  const off = privacyContent('en', false, FULL);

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
    expect(bnAccount).toContain('অ্যাকাউন্ট খুলতে এর যেকোনো একটি লাগে');
  });

  it('says the shortened form is seen only by the member and kept as it is, not locked (account_way.masked)', () => {
    const account = part(en.sections, 'account');
    expect(account).toMatch(/On \[My page\]\(\/me\) only you see a shortened form/);
    expect(account).toMatch(/That shortened form is kept as it is, not locked/);
    expect(account).toMatch(/Facebook has none/);
    expect(part(bn.sections, 'account')).toMatch(/ছোট রূপটি তালাবদ্ধ নয়, যেমন আছে তেমনই রাখা হয়/);
  });

  it('names the code’s numbers in both languages', () => {
    const codes = part(en.sections, 'codes');
    expect(codes).toContain(`${CODE_FACTS.digits} digits`);
    expect(codes).toContain(formatDuration(CODE_FACTS.validSec, 'en'));
    expect(codes).toContain(`${CODE_FACTS.tries} tries`);
    expect(part(bn.sections, 'codes')).toContain(formatDuration(CODE_FACTS.validSec, 'bn'));
    expect(part(bn.sections, 'codes')).toContain(formatNumber(CODE_FACTS.tries, 'bn'));
  });

  it('says how to delete the account, one line for each thing deletion does, with a line before what stays', () => {
    for (const [c, lead] of [[en, 'What stays:'], [bn, 'যা থেকে যায়:']] as const) {
      const body = c.sections.find((s) => s.id === 'delete-account')!.body;
      const [deleted, stays] = lists(c.sections, 'delete-account');
      expect(deleted).toHaveLength(ON_DELETE.deleted.length + ON_DELETE.withdrawn.length);
      expect(stays).toHaveLength(ON_DELETE.stays.length);
      expect(new Set([...deleted, ...stays]).size).toBe(deleted.length + stays.length);
      // The lead-in stands on its own, between the two lists.
      const at = body.indexOf(lead);
      expect(at).toBeGreaterThan(0);
      expect(body[at - 1]).toEqual({ list: deleted });
      expect(body[at + 1]).toEqual({ list: stays });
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
    expect(text).not.toMatch(/stops signing in with Facebook/);
    const bnText = all(bn.sections);
    expect(bnText).not.toMatch(/ফোন নম্বর বা ই-মেইল চাওয়া হয় না/);
    expect(bnText).not.toMatch(/দেশম্যাপ এগুলো চায়ও না/);
    expect(bnText).not.toMatch(/যোগাযোগের কোনো ঠিকানা রাখে না/);
    expect(part(en.sections, 'remove')).toContain('/privacy#delete-account');
  });

  it('writes Bangla as the review asked: one spelling of ইমেইল, the sheet’s words, plain words', () => {
    const bnText = [all(bn.sections), ...Object.values(bn.cookies.rows), all(termsContent('bn', true).sections)].join('\n');
    // The sheet's and /me's word list (C17 item 6): ইমেইল, ঢোকা and বের হওয়া, ঢোকার কোড; সবশেষ.
    expect(bnText).not.toContain('ই-মেইল');
    expect(bnText).not.toContain('সাইন ইনের কোড');
    expect(bnText).not.toContain('সর্বশেষ');
    // Only the moderators' own sign-in (a cookie of the console) keeps its word.
    expect(bnText.split('\n').filter((l) => /সাইন (ইন|আউট)/.test(l))).toEqual([bn.cookies.rows.admin]);
    // The new words only: the older page keeps its own (it is word for word as before with sign-up off).
    const offLines = new Set([...texts(privacyContent('bn', false, FULL).sections), privacyContent('bn', false, FULL).cookies.rows.session]);
    const newText = [...texts(bn.sections), bn.cookies.rows.session, bn.cookies.rows.join].filter((l) => !offLines.has(l)).join('\n');
    expect(newText).toContain('ফেরানো যায় না');
    expect(newText).not.toMatch(/ঘুলিয়ে|এর যেকোনো একটি চায়|আটকে থাকলে/);
    expect(part(bn.sections, 'delete-account')).toContain('কোনো মডারেটর আপনাকে আটকে দিয়ে থাকলে');
    expect(part(bn.sections, 'delete-account')).toContain('আর কোনো মডারেটর সেটি আটকে দিয়ে থাকলে সেই আটকও থাকে');
  });

  it('keeps every part of the page as it was', () => {
    for (const s of off.sections) expect(en.sections.find((x) => x.id === s.id), s.id).toBeDefined();
  });

  it('states no legal compliance and no accusation', () => {
    for (const c of [en, termsContent('en', true)]) expect(all(c.sections)).not.toMatch(/complian|comply|GDPR|lawful|certif|guarantee that your data/i);
    for (const c of [en, termsContent('en', true)]) expect(c.notice).not.toMatch(/complian|comply|GDPR|lawful|certif/i);
  });
});

// M1: who carries a code follows the sender really set for each way (transportOf), never a list.
describe.each([
  ['email real, mobile preview', EMAIL_REAL, 'Postmark', 'mobile'],
  ['mobile real, email preview', MOBILE_REAL, 'Alpha SMS', 'email'],
] as const)('/privacy codes with %s', (_, setup, real, preview) => {
  const en = privacyContent('en', true, setup);
  const bn = privacyContent('bn', true, setup);

  it('names the real sender, and says what it sees, for that one message', () => {
    for (const c of [en, bn]) {
      expect(part(c.sections, 'codes')).toContain(real);
      expect(part(c.sections, 'others')).toContain(real);
    }
    expect(part(en.sections, 'codes')).toMatch(new RegExp(`${real} sees your (email address|number) and the message, for that one message`));
  });

  it('names no service that is not in use', () => {
    for (const c of [en, bn]) {
      const text = [all(c.sections), ...Object.values(c.cookies.rows)].join('\n');
      for (const name of SERVICE_NAMES.filter((n) => n !== real)) expect(text).not.toContain(name);
    }
  });

  it('says plainly that in this preview no message is sent and the code is shown on the screen', () => {
    const by = preview === 'email' ? 'by email' : 'by text message';
    expect(part(en.sections, 'codes')).toContain(`In this preview no code is sent ${by}: the code is shown on the screen instead`);
    expect(part(bn.sections, 'codes')).toMatch(/এই প্রিভিউতে .* কোনো কোড পাঠানো হয় না: কোডটি পর্দাতেই দেখানো হয়/);
  });

  it('says what DeshMap itself does with the code, not that it sends one', () => {
    expect(part(en.sections, 'codes')).toMatch(/DeshMap makes a code of/);
    expect(part(en.sections, 'codes')).not.toMatch(/DeshMap sends a code/);
  });
});

describe('/privacy codes when a way has no sender', () => {
  it('says that way is not offered, and names no service', () => {
    const c = privacyContent('en', true, { email: null, mobile: { kind: 'screen' }, facebook: false });
    expect(part(c.sections, 'codes')).toContain('Codes by email are not offered at present.');
    for (const name of SERVICE_NAMES) expect(all(c.sections)).not.toContain(name);
    expect(part(c.sections, 'account')).toMatch(/^To make an account DeshMap asks for a Bangladesh mobile number\./m);
  });
});

// M2: the Facebook part, word by word against src/lib/auth/facebook.ts (proved in facts.test.ts).
describe('/privacy, signing in with Facebook', () => {
  it('is there only when Facebook is set up; #delete-account is there either way', () => {
    for (const lang of ['bn', 'en'] as const) {
      const without = privacyContent(lang, true, MOBILE_REAL);
      expect(without.sections.map((s) => s.id)).toEqual(PRIVACY_ON.filter((id) => id !== 'facebook'));
      expect(all(without.sections)).not.toContain('/privacy#facebook');
      expect(part(without.sections, 'others')).not.toContain('Facebook');
      expect(privacyContent(lang, true, EMAIL_REAL).sections.map((s) => s.id)).toEqual(PRIVACY_ON);
    }
  });

  it('says what the code does: public_profile only, the key used once and dropped, the app’s number kept as a mark and locked', () => {
    const fb = part(privacyContent('en', true, FULL).sections, 'facebook');
    expect(fb).toMatch(/asks Facebook only for the basic public profile permission \(public_profile\), and for no email/);
    expect(fb).toMatch(/does not read or keep your name, picture or friends/);
    expect(fb).toMatch(/uses it once, only to ask Facebook which Facebook account signed in and whether the key was made for DeshMap/);
    expect(fb).toMatch(/the key is dropped; it is stored nowhere/);
    expect(fb).toMatch(/only the number Facebook gives you for DeshMap alone, in two forms: a mark made with a secret key.*and a locked copy/);
    expect(fb).toMatch(/does not delete your DeshMap account/);
    expect(fb).toContain('[Deleting your account](/privacy#delete-account)');
    const bnFb = part(privacyContent('bn', true, FULL).sections, 'facebook');
    expect(bnFb).toContain('public_profile');
    expect(bnFb).toMatch(/একবারই ব্যবহার করে/);
    expect(bnFb).toMatch(/তালাবদ্ধ কপি/);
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

  it('says which names are refused, as checkPublicName refuses them', () => {
    for (const name of ['DeshMap', 'Desh Map Team', 'দেশম্যাপ', 'Moderator', 'মডারেটর', 'admin', 'অ্যাডমিন']) expect(checkPublicName(name), name).toEqual({ ok: false, reason: 'reserved' });
    // The rule reserves these three only: an office or "official" is not in it, so the page does not say so.
    for (const name of ['Upazila Office', 'Official']) expect(checkPublicName(name).ok, name).toBe(true);
    expect(part(termsContent('en', true).sections, 'account')).toContain('A name that reads as DeshMap, moderator or admin is not accepted');
    expect(part(termsContent('bn', true).sections, 'account')).toContain('যে নাম দেশম্যাপ (DeshMap), মডারেটর বা অ্যাডমিন বলে পড়া যায়, তা নেওয়া হয় না');
    expect(lists(termsContent('en', true).sections, 'account').flat().join('\n')).not.toMatch(/office|official/i);
  });
});

// M4 (B32): the whole owner rule, with the buttons named by the very words the screens use.
describe('/privacy, a member’s position (network step 2, B32)', () => {
  const positionLines = (lang: 'bn' | 'en', signup: boolean) => texts(privacyContent(lang, signup, FULL).sections.filter((s) => s.id === 'position'));
  const member = (lang: 'bn' | 'en') => positionLines(lang, true).find((l) => l.includes(`**${t(lang, 'contrib.position.whereNow')}**`)) ?? '';

  it('names both buttons from the screens’ keys, and says who sends what', () => {
    for (const lang of ['bn', 'en'] as const) {
      expect(member(lang)).toContain(`**${t(lang, 'contrib.position.whereNow')}**`);
      expect(member(lang)).toContain(`**${t(lang, 'contrib.position.keepHere')}**`);
    }
    expect(member('en')).toMatch(/signed in, and you press \*\*Where I am now\*\* or turn on \*\*Keep my area where I am\*\*, your phone sends your exact position/);
    expect(member('bn')).toMatch(/যোগ দিয়ে ঢুকে থাকা অবস্থায়/);
    expect(member('bn')).toMatch(/ফোন আপনার সঠিক অবস্থান পাঠায়/);
  });

  it('says only the latest one is kept, locked, shown to nobody', () => {
    expect(member('en')).toMatch(/keeps only the latest one, locked, and shows it to nobody/);
    expect(member('bn')).toMatch(/রাখে শুধু সবশেষটি, তালাবদ্ধ করে, আর কাউকে দেখায় না/);
  });

  it('names every way it is deleted', () => {
    expect(member('en')).toMatch(/deleted when you turn \*\*Keep my area where I am\*\* off, when you delete it yourself, and when you delete your account/);
    expect(member('bn')).toMatch(/\*\*আমি যেখানে যাই, এলাকা সেখানেই থাকুক\*\* বন্ধ করলে, নিজে মুছে দিলে, বা অ্যাকাউন্ট মুছে দিলে এটি মুছে যায়/);
  });

  it('says plainly that a visitor who is not signed in is not touched', () => {
    expect(positionLines('en', true)).toContain('If you are not signed in, none of this applies to you: your position is sent only in the cases above, when you choose it yourself.');
    expect(positionLines('bn', true).some((l) => l.startsWith('না ঢুকে থাকলে এর কিছুই আপনার বেলায় খাটে না'))).toBe(true);
  });

  it('keeps the part as it was, and says nothing of this with sign-up off', () => {
    for (const lang of ['bn', 'en'] as const) {
      // One word changes in Bangla with sign-up on: "exact position" is সঠিক অবস্থান, as the screens say (C17 m2).
      const same = (line: string) => (lang === 'bn' ? line.replace('আপনার ঠিক অবস্থান', 'আপনার সঠিক অবস্থান') : line);
      for (const line of positionLines(lang, false)) expect(positionLines(lang, true)).toContain(same(line));
      expect(positionLines(lang, true)).toHaveLength(positionLines(lang, false).length + 2);
      expect(positionLines(lang, false).join('\n')).not.toContain(t(lang, 'contrib.position.whereNow'));
      expect(positionLines(lang, false).join('\n')).not.toContain(t(lang, 'contrib.position.keepHere'));
    }
  });
});
