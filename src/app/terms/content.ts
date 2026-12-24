// The words of /terms, in both languages: the rules for using DeshMap and for what a citizen sends.
// Server-only prose (docs/ARCHITECTURE.md "i18n"). Each rule matches what the site does: data
// copied from official sources (docs/SPEC.md), indicators that are not accusations, user content
// invisible until approved, corrections through /corrections.

import 'server-only';
import type { LegalSection } from '@/components/legal/LegalDoc';
import { formatDate } from '@/lib/format';
import type { Lang } from '@/lib/i18n';
import { LEGAL_CHECKED_ON } from '@/lib/legal/facts';
import { netSignup } from '@/lib/switches';

export interface TermsContent {
  meta: { description: string };
  lead: string;
  /** Only while sign-up is on: these words are not final, a lawyer's review is still to come. */
  notice?: string;
  checked: string;
  contents: string;
  sections: LegalSection[];
  more: { label: string; privacy: string; privacyBody: string; corrections: string; correctionsBody: string };
}

function bn(): TermsContent {
  return {
    meta: { description: 'দেশম্যাপ ব্যবহারের নিয়ম: তথ্য কোথা থেকে আসে, কতটা ভরসা করা যায়, আর আপনার পাঠানো ছবি ও রিপোর্টের নিয়ম।' },
    lead: 'দেশম্যাপ ব্যবহারের নিয়ম, আর আপনি যা পাঠান তার নিয়ম। দেশম্যাপ ব্যবহার করা মানে এই নিয়মগুলো মেনে নেওয়া।',
    checked: `শেষ বদল: ${formatDate(LEGAL_CHECKED_ON, 'bn')}`,
    contents: 'এই পাতায়',
    sections: [
      {
        id: 'what',
        title: 'দেশম্যাপ কী',
        body: [
          'দেশম্যাপ একটি স্বাধীন ওয়েবসাইট। কোনো সরকারি অফিস এটি চালায় না, আর এটি কোনো সরকারি অফিসের হয়ে কথা বলে না।',
          'এখানে যা দেখেন, তা সরকারের নিজের প্রকাশ করা তথ্যের কপি: ই-জিপি, ইউনিয়ন ও উপজেলার ওয়েবসাইট, বার্ষিক উন্নয়ন কর্মসূচি, এলজিইডি আর [“তথ্য কোথা থেকে আসে” পাতায়](/data#sources) লেখা অন্য উৎস।',
        ],
      },
      {
        id: 'check',
        title: 'ভরসা করার আগে মিলিয়ে দেখুন',
        body: [
          'তথ্য যেমন প্রকাশিত, তেমনই কপি করা হয়; তাই তা ভুল, পুরোনো বা অসম্পূর্ণ হতে পারে। কাজের জায়গা অনেক সময় আনুমানিক — সাইট সব সময় বলে জায়গাটি কতটা নিশ্চিত।',
          'প্রতিটি কাজের পাশে মূল সরকারি পাতার লিংক থাকে। দর জমা, টাকা দেওয়া বা অভিযোগ করার মতো কিছু করার আগে সেখানে মিলিয়ে নিন।',
        ],
      },
      {
        id: 'warranty',
        title: 'কোনো নিশ্চয়তা নেই',
        body: [
          'দেশম্যাপ বিনা মূল্যে, যেমন আছে তেমন দেওয়া হয়। তথ্য সঠিক বা সম্পূর্ণ হবে, বা সাইট সব সময় চালু থাকবে — এমন কোনো নিশ্চয়তা নেই। আইন যত দূর অনুমতি দেয়, দেশম্যাপ ব্যবহার করে কোনো ক্ষতি হলে দেশম্যাপ তার দায় নেয় না।',
        ],
      },
      {
        id: 'notes',
        title: 'নোট মানে অভিযোগ নয়',
        body: [
          '“একটিই দর জমা পড়েছে” বা “সময় পেরিয়েছে” জাতীয় নোট প্রকাশিত তথ্য থেকে পাওয়া তথ্য মাত্র, কোনো অনিয়মের প্রমাণ নয়। কারও বিরুদ্ধে অভিযোগ হিসেবে এগুলো তুলে ধরবেন না।',
        ],
      },
      {
        id: 'data',
        title: 'তথ্য ব্যবহার',
        body: [
          'দেশম্যাপ পড়ার জন্য: একবারে একটি জায়গা বা একটি কাজ। দেশম্যাপের নিজের সংকলন — কোন কাজ কোথায় তা বের করা, রেকর্ড জোড়া লাগানো, সহজ শিরোনাম — নামানো বা অন্য কাজে ব্যবহারের জন্য দেওয়া হয় না। কোনো ফাইল বা এপিআই নেই।',
          'যন্ত্র দিয়ে এই সাইট থেকে তথ্য তুলে নেওয়া (স্ক্র্যাপিং, একসঙ্গে অনেক নামানো) চলবে না। সাইট কত দ্রুত আর কত দূর পর্যন্ত পড়া যায় তা সীমিত রাখে, আর এমন চেষ্টা আটকে দিতে পারে।',
          'প্রতিটি রেকর্ড সরকার বা দাতা সংস্থার প্রকাশ করা, আর প্রতিটি কাজের পাতায় মূল পাতার লিংক থাকে। কোনো রেকর্ড ব্যবহার করতে চাইলে সেই মূল উৎস থেকে নিন, তার শর্ত মেনে। পটভূমির মানচিত্রের তথ্য: © OpenStreetMap-এর অবদানকারীরা, Open Database License (ODbL)। সব উৎস আর তাদের শর্ত [“তথ্য কোথা থেকে আসে” পাতায়](/data#sources)।',
        ],
      },
      {
        id: 'sending',
        title: 'আপনি যা পাঠাতে পারেন',
        body: [
          {
            list: [
              'শুধু সরকারি কাজের ছবি আর রিপোর্ট, যা আপনি নিজে তুলেছেন বা লিখেছেন।',
              'কোনো সাধারণ মানুষকে চেনা যায় এমন কিছু পাঠাবেন না: স্পষ্ট মুখ, নাম, ফোন নম্বর, পরিচয়পত্রের নম্বর, গাড়ির নম্বর।',
              'মিথ্যা, গালাগাল, ঘৃণা ছড়ানো, নির্বাচন নিয়ে বা বিজ্ঞাপনের কোনো কিছু পাঠাবেন না।',
              'পাঠানো জিনিস মডারেটর অনুমোদন না করা পর্যন্ত শুধু আপনি আর মডারেটররা দেখেন। মডারেটর যে কোনো জিনিস ফিরিয়ে দিতে বা পরে সরিয়ে নিতে পারেন।',
            ],
          },
        ],
      },
      {
        id: 'licence',
        title: 'আপনি যে অনুমতি দেন',
        body: [
          'আপনার তোলা ছবি আর লেখা রিপোর্টের স্বত্ব আপনারই থাকে। পাঠিয়ে আপনি দেশম্যাপকে বিনা মূল্যে, একচেটিয়া নয় এমন অনুমতি দেন: জিনিসটি রেখে দিতে, ছোট-বড় কপি বানাতে, আর দেশম্যাপের পাতায় ও শেয়ারের ছবিতে দেখাতে — “একজন নাগরিক” পাঠিয়েছেন বলে, সরিয়ে না নেওয়া পর্যন্ত।',
          'পাঠিয়ে আপনি জানান যে জিনিসটি আপনার নিজের, আর তা পাঠানোয় কোনো আইন ভাঙা হয় না।',
        ],
      },
      {
        id: 'takedown',
        title: 'ভুল ঠিক করা আর কিছু সরাতে বলা',
        body: [
          'যা এখনো অপেক্ষায়, তা আপনি নিজেই [আমার পাতা](/me) থেকে ফিরিয়ে নিতে পারেন। কোনো তথ্য ভুল মনে হলে, বা কোনো ছবি বা রিপোর্ট সরাতে চাইলে, [ভুল জানানোর পাতায়](/corrections) জানান। সরকারি তথ্য শুধু যে অফিস তা প্রকাশ করেছে, তারাই বদলাতে পারে; প্রতিটি কাজের পাতায় সেই অফিসের প্রকাশিত যোগাযোগের ঠিকানা থাকে।',
        ],
      },
      {
        id: 'changes',
        title: 'নিয়ম বদলালে',
        body: ['এই নিয়ম বদলালে নতুন নিয়ম এই পাতায়, নতুন তারিখসহ দেওয়া হবে।'],
      },
    ],
    more: {
      label: 'আরও',
      privacy: 'গোপনীয়তা',
      privacyBody: 'দেশম্যাপ আপনার সম্পর্কে কী জানে, কী রাখে, কত দিন।',
      corrections: 'ভুল চোখে পড়েছে?',
      correctionsBody: 'কোনো তথ্য ভুল মনে হলে, বা কিছু সরাতে চাইলে জানান।',
    },
  };
}

function en(): TermsContent {
  return {
    meta: { description: 'The rules for using DeshMap: where the data comes from, how far to trust it, and the rules for the photos and reports you send.' },
    lead: 'The rules for using DeshMap, and for what you send to it. Using DeshMap means accepting them.',
    checked: `Last changed: ${formatDate(LEGAL_CHECKED_ON, 'en')}`,
    contents: 'On this page',
    sections: [
      {
        id: 'what',
        title: 'What DeshMap is',
        body: [
          'DeshMap is an independent website. No government office runs it, and it does not speak for any government office.',
          'What you see here is a copy of information the government itself published: e-GP, union and upazila websites, the Annual Development Programme, LGED, and the other sources listed on the [“Where this information comes from” page](/data#sources).',
        ],
      },
      {
        id: 'check',
        title: 'Check before you rely on it',
        body: [
          'The information is copied as it was published, so it may be wrong, out of date or incomplete. The place of a work is often approximate — the site always says how sure the place is.',
          'Every work links to its official source page. Before you act on something — a bid, a payment, a complaint — check it there.',
        ],
      },
      {
        id: 'warranty',
        title: 'No guarantee',
        body: [
          'DeshMap is offered free and as it is. There is no guarantee that the information is correct or complete, or that the site is always available. As far as the law allows, DeshMap is not responsible for any loss caused by using it.',
        ],
      },
      {
        id: 'notes',
        title: 'Notes are not accusations',
        body: [
          'Notes such as “only one bid was received” or “overdue” are facts from published data, not findings of wrongdoing. Do not present them as an accusation against anyone.',
        ],
      },
      {
        id: 'data',
        title: 'Using the data',
        body: [
          'DeshMap is for reading: one place or one work at a time. DeshMap’s own compilation — where each work is, which records belong together, the plain titles — is not offered for download or reuse. There is no file and no API.',
          'Collecting information from this site by machine (scraping, bulk downloading) is not allowed. The site limits how fast and how far anyone can read it, and may block such attempts.',
          'Every record was published by the Government or by a lender, and every work’s page links to the page it came from. To use a record, take it from that source, on its terms. Basemap data: © OpenStreetMap contributors, Open Database License (ODbL). All sources and their terms are on the [“Where this information comes from” page](/data#sources).',
        ],
      },
      {
        id: 'sending',
        title: 'What you may send',
        body: [
          {
            list: [
              'Only photos and reports of government works that you took or wrote yourself.',
              'Nothing that identifies a private person: clear faces, names, phone numbers, ID numbers, number plates.',
              'Nothing false, abusive or hateful, nothing about elections, and no adverts.',
              'What you send is seen only by you and the moderators until a moderator approves it. A moderator may refuse anything, or take it down later.',
            ],
          },
        ],
      },
      {
        id: 'licence',
        title: 'The permission you give',
        body: [
          'You keep the copyright of the photos you take and the reports you write. By sending them you give DeshMap a free, non-exclusive permission to keep them, make copies at other sizes, and show them on DeshMap’s pages and share pictures — marked as sent by “a citizen”, until they are taken down.',
          'By sending, you confirm that it is your own, and that sending it breaks no law.',
        ],
      },
      {
        id: 'takedown',
        title: 'Corrections and takedowns',
        body: [
          'Anything still waiting you can withdraw yourself, from [My page](/me). If something looks wrong, or you want a photo or report taken down, tell us on the [corrections page](/corrections). Only the office that published an official record can change it; every work page shows that office’s contact details as published.',
        ],
      },
      {
        id: 'changes',
        title: 'If these rules change',
        body: ['If these rules change, the new rules will be put on this page with a new date.'],
      },
    ],
    more: {
      label: 'More',
      privacy: 'Privacy',
      privacyBody: 'What DeshMap learns about you, what it keeps, and for how long.',
      corrections: 'Spotted a mistake?',
      correctionsBody: 'If something looks wrong, or you want something removed, tell us.',
    },
  };
}

/** The rules; with sign-up on (network step 2) also the rules for an account, after what you may send. */
export function termsContent(lang: Lang, signup: boolean = netSignup()): TermsContent {
  const base = lang === 'bn' ? bn() : en();
  if (!signup) return base;
  const at = base.sections.findIndex((s) => s.id === 'sending');
  return { ...base, notice: SIGNUP_NOTICE[lang], sections: [...base.sections.slice(0, at + 1), lang === 'bn' ? accountBn() : accountEn(), ...base.sections.slice(at + 1)] };
}

/* ───────────── network step 2: sign-up (card C13, SPEC B24) ───────────── */

/** Said near the top while sign-up is on (owner, 25 Dec 2026): these words are not final. */
const SIGNUP_NOTICE: Record<Lang, string> = {
  bn: 'অ্যাকাউন্ট নিয়ে এই পাতার অংশটি নতুন। এই লেখা চূড়ান্ত নয়; একজন আইনজীবীর পর্যালোচনা এখনো বাকি।',
  en: 'The part of this page about accounts is new. This wording is not final; a lawyer’s review is still to come.',
};

function accountBn(): LegalSection {
  return {
    id: 'account',
    title: 'আপনার অ্যাকাউন্ট',
    body: [
      {
        list: [
          'অ্যাকাউন্ট খুলতে হয় নিজের মোবাইল নম্বর, নিজের ই-মেইল ঠিকানা, নিজের Facebook বা পাসকি দিয়ে। অন্য কারও নম্বর বা ই-মেইল দিয়ে অ্যাকাউন্ট খুলবেন না।',
          'সাইন ইনের কোড শুধু আপনার জন্য। দেশম্যাপ কখনো ফোন করে কোড চায় না; কেউ কোড চাইলে দেবেন না।',
          'যে নাম বাছেন, তা যেন অন্য কেউ সেজে না হয়।',
          'যে নাম দেশম্যাপ (DeshMap), মডারেটর বা অ্যাডমিন বলে পড়া যায়, তা নেওয়া হয় না, যাতে কেউ নিজেকে দেশম্যাপ দলের লোক বলে দেখাতে না পারে।',
          'নিয়ম না মানলে মডারেটর অ্যাকাউন্ট আটকে দিতে পারেন। আটকে দেওয়া অ্যাকাউন্টের নম্বর, ই-মেইল বা Facebook দিয়ে আবার অ্যাকাউন্ট খোলা যায় না, অ্যাকাউন্ট মুছে ফেলার পরেও।',
          'যেকোনো সময় নিজের অ্যাকাউন্ট নিজে মুছতে পারেন; কী মোছে আর কী থাকে, তা [অ্যাকাউন্ট মোছা](/privacy#delete-account) অংশে লেখা আছে।',
        ],
      },
    ],
  };
}

function accountEn(): LegalSection {
  return {
    id: 'account',
    title: 'Your account',
    body: [
      {
        list: [
          'Make an account with your own mobile number, your own email address, your own Facebook, or a passkey. Do not make one with somebody else’s number or email.',
          'A sign-in code is for you alone. DeshMap never asks for a code by phone; if anyone asks you for one, do not give it.',
          'The name you choose must not pretend to be somebody else.',
          'A name that reads as DeshMap, moderator or admin is not accepted, so that nobody can pass for the DeshMap team.',
          'A moderator may block an account that breaks these rules. A blocked account’s number, email address or Facebook cannot make a new account, also after the account is deleted.',
          'You can delete your account yourself at any time; what is deleted and what stays is under [Deleting your account](/privacy#delete-account).',
        ],
      },
    ],
  };
}
