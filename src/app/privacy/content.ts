// The words of /privacy, in both languages: what DeshMap learns about a person, what it keeps, for
// how long and who sees it. Server-only prose (docs/ARCHITECTURE.md "i18n"). Every sentence was
// checked against the code, not the docs; the numbers come from src/lib/legal/facts.ts, which a
// test holds to the code that enforces them. A change to what the site does changes this page.

import 'server-only';
import type { LegalSection } from '@/components/legal/LegalDoc';
import { formatDate, formatDuration, formatNumber } from '@/lib/format';
import type { Lang } from '@/lib/i18n';
import { t } from '@/lib/i18n/messages';
import {
  CODE_FACTS,
  KEPT,
  LEGAL_CHECKED_ON,
  MAP_SQUARE_KM,
  ON_DELETE,
  SEND_LIMITS,
  signupSetup,
  type SignupSetup,
  type CookieKey,
  type DeletedKey,
  type StaysKey,
  type WithdrawnKey,
} from '@/lib/legal/facts';
import { netSignup } from '@/lib/switches';

export interface PrivacyContent {
  meta: { description: string };
  lead: string;
  /** Only while sign-up is on: these words are not final, a lawyer's review is still to come. */
  notice?: string;
  checked: string;
  contents: string;
  sections: LegalSection[];
  cookies: { name: string; what: string; kept: string; rows: Record<CookieKey, string> };
  more: { label: string; terms: string; termsBody: string; corrections: string; correctionsBody: string };
}

/** The two buttons that send a member's position, by the very words the screens show (contrib.position.*). */
function positionButtons(lang: Lang): { now: string; keep: string } {
  return { now: t(lang, 'contrib.position.whereNow'), keep: t(lang, 'contrib.position.keepHere') };
}

function bn(signup: boolean): PrivacyContent {
  const d = (sec: number) => formatDuration(sec, 'bn');
  const n = (x: number) => formatNumber(x, 'bn');
  const here = positionButtons('bn');
  return {
    meta: { description: 'দেশম্যাপ আপনার সম্পর্কে কী জানে, কী রাখে, কত দিন রাখে, আর কে দেখে — সহজ ভাষায়।' },
    lead: 'দেশম্যাপ আপনার সম্পর্কে কী জানে, কী রাখে, কত দিন রাখে, আর কে তা দেখে। এই পাতায় লেখা আছে সাইটটি আজ যা করে; কাজ বদলালে পাতাও বদলাবে।',
    checked: `সাইটের কাজের সঙ্গে শেষ মিলিয়ে দেখা হয়েছে: ${formatDate(LEGAL_CHECKED_ON, 'bn')}`,
    contents: 'এই পাতায়',
    sections: [
      {
        id: 'reading',
        title: 'পড়া',
        body: [
          {
            list: [
              'কিছু পড়ার জন্য কোনো অ্যাকাউন্ট লাগে না, আর শুধু পড়লে আপনার ফোনে কোনো পরিচয় তৈরি হয় না।',
              'কোনো বিজ্ঞাপন নেই, ভিজিটর গোনার বা পিছু নেওয়ার কোনো স্ক্রিপ্ট নেই। অক্ষর, মানচিত্র আর সব স্ক্রিপ্ট আসে দেশম্যাপের নিজের সার্ভার থেকে; পাতা দেখাতে আপনার ব্রাউজার অন্য কোনো কোম্পানির কাছে কিছু চায় না।',
              'আপনি কোন কোন পাতা পড়লেন, দেশম্যাপ তার হিসাব রাখে না। দেশম্যাপের নিজের লগে আপনার ইন্টারনেট ঠিকানা (আইপি) রাখা হয় না।',
            ],
          },
        ],
      },
      {
        id: 'position',
        title: 'আপনার অবস্থান',
        body: [
          {
            list: [
              '“আমার কাছে” চাপলে আপনি কোন এলাকায় আছেন, তা ফোনেই বের করা হয় — ফোন এলাকার সীমানার ফাইল নামিয়ে নেয়। আপনার অবস্থান পাঠানো হয় না।',
              `ক্যামেরা বা ছবির পাতা আশপাশের কাজ খুঁজলে ফোন চায় মানচিত্রের পুরো একেকটি বর্গ, প্রায় ${n(MAP_SQUARE_KM)} কিলোমিটার চওড়া, তার নম্বর দিয়ে। কোনো কোনো পাতা আপনার ইউনিয়ন বা উপজেলার কাজ চায় তার কোড দিয়ে। সার্ভার জানে বর্গ বা এলাকাটি, তার ভেতরে আপনি ঠিক কোথায়, তা নয়।`,
              'আপনার ঠিক অবস্থান যায় শুধু তখন, যখন আপনি নিজে বেছে নেন: কাজের জায়গা দেখাতে মানচিত্রে পিন বসালে; খোলা রিপোর্টে **আমার সঠিক অবস্থানও পাঠান** বেছে নিলে; বা ছবির সঙ্গে **ছবিতে লেখা স্থানও পাঠান** বেছে নিলে। তা না বাছলে ক্যামেরার পাতায় ফোন ছবি থেকে জায়গাটি মুছে তারপর পাঠায়।',
              'কাজের পাতায় “কাজটি কি নিজের চোখে দেখেছেন?” অংশের **ছবি** ফর্মে ছবির ফাইলটিই পাঠানো হয়। তাতে জায়গা রাখা থাকলে মডারেটররা শুধু দেখেন কাজটি থেকে ছবিটি কত দূরে তোলা; সিদ্ধান্ত হলেই জায়গাটি মুছে ফেলা হয়।',
              'রিপোর্টের সঙ্গে পাঠানো আপনার অবস্থান শুধু মডারেটররা দেখেন। মডারেটর সিদ্ধান্ত নিলে, বা আপনি রিপোর্ট ফিরিয়ে নিলে, তা মুছে ফেলা হয়।',
              'কাজের জায়গা দেখাতে বসানো পিন মডারেটর অনুমোদন করলে সবাই দেখতে পান, কারণ সেটি কাজের জায়গা, আপনার নয়।',
              // A member's position (network step 2, B32), only while sign-up is switched on.
              ...(signup
                ? [
                    `দেশম্যাপে যোগ দিয়ে ঢুকে থাকা অবস্থায় **${here.now}** চাপলে, বা **${here.keep}** চালু করলে, ফোন আপনার সঠিক অবস্থান পাঠায়: আপনি কোথায়, ফোন তা কত নিখুঁতভাবে জানে, আর কখন। সার্ভার তা থেকে আপনার উপজেলা ও ইউনিয়ন বের করে। দেশম্যাপ রাখে শুধু সবশেষটি, তালাবদ্ধ করে, আর কাউকে দেখায় না, মডারেটরদেরও না। নতুনটি এলে আগেরটি মুছে যায়, তাই আপনি কোথায় কোথায় ছিলেন তার কোনো হিসাব থাকে না। **${here.keep}** বন্ধ করলে, নিজে মুছে দিলে, বা অ্যাকাউন্ট মুছে দিলে এটি মুছে যায়।`,
                    'না ঢুকে থাকলে এর কিছুই আপনার বেলায় খাটে না: আপনার অবস্থান যায় শুধু ওপরে লেখা ক্ষেত্রগুলোতে, যখন আপনি নিজে বেছে নেন।',
                  ]
                : []),
            ],
          },
        ],
      },
      {
        id: 'photos',
        title: 'ছবি',
        body: [
          {
            list: [
              'কোনো ছবি দেখানোর আগে সার্ভার তার নতুন কপি বানায় — বড়টি সবচেয়ে বেশি ১,৬০০ পিক্সেল, ছোটটি ৪৮০ পিক্সেল। নতুন কপিতে ভেতরের কোনো লুকোনো তথ্য থাকে না: না জায়গা, না ফোনের মডেল, না সময়। আপনার পাঠানো আসল ফাইলটি রাখা হয় না।',
              'খুব বড় ছবি (৯.৫ মেগাবাইটের বেশি) আগে ফোনেই ছোট করা হয়।',
              'অনুমোদনের পর ছবির সঙ্গে দেখানো হয় শুধু ছবিটি কোন দিন তোলা।',
              'নাগরিকদের পাঠানো ছবি শুধু সাইটে, কাজের পাতায় দেখা যায়; দেশম্যাপ ছবির, বা অন্য কিছুর, কোনো ফাইল বা এপিআই দেয় না।',
            ],
          },
        ],
      },
      {
        id: 'sending',
        title: 'আপনি যা পাঠান, কে দেখে',
        body: [
          {
            list: [
              'ছবি, রিপোর্ট, পিন বা অন্য তথ্য মডারেটর অনুমোদন না করা পর্যন্ত শুধু আপনি আর মডারেটররা দেখতে পান।',
              'অনুমোদনের পর তা সবাই দেখেন, “একজন নাগরিক” পাঠিয়েছেন বলে চিহ্ন দিয়ে। আপনার নাম, অ্যাকাউন্ট বা ফোন কখনো দেখানো হয় না। নাগরিকের পাঠানো কিছু কখনো সরকারি তথ্যের জায়গা নেয় না।',
              'মডারেটর দেশম্যাপ দলের একজন মানুষ। তিনি দেখেন আপনি কী পাঠিয়েছেন, আর আপনি সাইন ইন করে থাকলে আপনার বেছে নেওয়া নাম। আপনার ফোন নম্বর, ই-মেইল বা ইন্টারনেট ঠিকানা তিনি দেখেন না — দেশম্যাপ এগুলো চায়ও না।',
              'যা এখনো অপেক্ষায় আছে, তা আপনি নিজেই [আমার পাতা](/me) থেকে ফিরিয়ে নিতে পারেন।',
            ],
          },
        ],
      },
      {
        id: 'device',
        title: 'আপনার ফোনের পরিচয় ও পাসকি',
        body: [
          {
            list: [
              'প্রথম বার কিছু পাঠালে, সতর্কবার্তা চালু করলে বা ভুল জানালে সাইট এই ব্রাউজারকে একটি এলোমেলো পরিচয় দেয়, একটি কুকিতে। এটি আপনার নাম, নম্বর বা ফোনের সঙ্গে যুক্ত নয়। এ দিয়ে আপনি নিজের পাঠানো জিনিস দেখতে পান, আর দিনের সীমা মানা হয়।',
              'অন্য ফোনেও নিজের রিপোর্ট দেখতে চাইলে পাসকি যোগ করতে পারেন। চাবি থাকে আপনার ফোনে; সার্ভার রাখে শুধু তার খোলা অংশ আর পাসকিটি কোন ধরনের, সেই কারিগরি বিবরণ। আঙুলের ছাপ, মুখ বা পিন কখনো ফোন ছেড়ে যায় না।',
              'অ্যাকাউন্টে থাকে শুধু আপনার বেছে নেওয়া একটি নাম। ফোন নম্বর বা ই-মেইল চাওয়া হয় না।',
              'সাইন আউট করলে এই ব্রাউজার থেকে সাইন ইন আর ফোনের পরিচয় দুটোই মুছে যায়।',
            ],
          },
        ],
      },
      {
        id: 'limits',
        title: 'সীমা',
        body: [
          `ভরে যাওয়া ঠেকাতে একটি ফোন থেকে ঘণ্টায় ${n(SEND_LIMITS.perHour)}টি আর দিনে ${n(SEND_LIMITS.perDay)}টি জিনিস পাঠানো যায়, আর একসঙ্গে ${n(SEND_LIMITS.waiting)}টি অপেক্ষায় থাকতে পারে। এ জন্য সার্ভার ইন্টারনেট ঠিকানা আর ফোনের পরিচয় ধরে অনুরোধ গোনে, কিন্তু গোনা রাখে একটি গোপন চাবি দিয়ে ঘুলিয়ে ফেলা কোডের নামে — ঠিকানাটি নিজে কখনো রাখা হয় না। প্রতিটি গোনা তার সময় ফুরোলেই মুছে যায়, সবচেয়ে বেশি ${d(KEPT.rateCountSec)} পরে।`,
        ],
      },
      {
        id: 'follow',
        title: 'অনুসরণ ও সতর্কবার্তা',
        body: [
          {
            list: [
              'আপনি যে এলাকা বা কাজ অনুসরণ করেন, তার তালিকা থাকে আপনার ফোনে। সতর্কবার্তা চালু করলে বা সাইন ইন করলে তবেই তালিকাটি সার্ভারে যায়, যাতে সতর্কবার্তা আপনার কাছে পৌঁছায়।',
              'সতর্কবার্তা পৌঁছায় আপনার ব্রাউজারের নিজের পুশ সেবা দিয়ে (যেমন Chrome-এ Google-এর, Firefox-এ Mozilla-র)। বার্তাটি এমনভাবে তালা দেওয়া থাকে যে শুধু আপনার ব্রাউজারই পড়তে পারে।',
              'সাইন ইন না করা ফোনে সতর্কবার্তা বন্ধ করলে তালিকাটি সার্ভার থেকে মুছে যায়।',
            ],
          },
        ],
      },
      {
        id: 'corrections',
        title: 'ভুল জানানো',
        body: ['[ভুল জানানোর পাতা](/corrections) নাম, ফোন নম্বর বা ই-মেইল চায় না। পাঠানো অনুরোধ দেশম্যাপ দল পড়ে, সাইটে দেখানো হয় না, আর রেখে দেওয়া হয়। কী হলো, তা আপনি একই ফোন থেকে সেই পাতাতেই দেখতে পান।'],
      },
      {
        id: 'kept',
        title: 'কত দিন রাখা হয়',
        body: [
          {
            list: [
              `আপলোড করা কিন্তু পাঠানো হয়নি এমন ছবি: ${d(KEPT.unsentUploadSec)}।`,
              `ফিরিয়ে নেওয়া, বাতিল বা সরিয়ে নেওয়া ছবির ফাইল: ${d(KEPT.decidedFilesSec)}, তারপর মুছে ফেলা হয়। কিছু পাঠানো হয়েছিল আর কী সিদ্ধান্ত হলো, সেই নোটটুকু থেকে যায়।`,
              `যে ফোনের পরিচয় দিয়ে কিছু পাঠানো বা অনুসরণ করা হয়নি: ${d(KEPT.idleIdentitySec)} ব্যবহার না হলে মুছে যায়।`,
              'অনুমোদিত ছবি ও রিপোর্ট: সরিয়ে না নেওয়া পর্যন্ত রাখা ও দেখানো হয়।',
              `একটি ব্রাউজারে সাইন ইন: ${d(KEPT.sessionSec)}।`,
              `সীমার গোনা: সবচেয়ে বেশি ${d(KEPT.rateCountSec)}।`,
              `ডেটাবেস আর ছবির তালা দেওয়া ব্যাকআপ: ${d(KEPT.backupSec)}।`,
              'মডারেটরদের সিদ্ধান্তের খাতা আর ভুল জানানোর অনুরোধ: রেখে দেওয়া হয়।',
            ],
          },
        ],
      },
      {
        id: 'cookies',
        title: 'কুকি আর ফোনে যা থাকে',
        body: [
          'দেশম্যাপ শুধু নিজের কুকি রাখে; বিজ্ঞাপন বা পিছু নেওয়ার কোনো কুকি নেই, অন্য কারও কুকিও নেই।',
          { slot: 'cookies' },
          'ব্রাউজারের নিজের জায়গায়, আপনার ফোনেই থাকে: আপনি যা অনুসরণ করেন, সাম্প্রতিক খোঁজ, শেষ যে এলাকা দেখেছেন, লাইভ মানচিত্রের অনুমতির উত্তর, আর ইন্টারনেট ছাড়া দেখার জন্য রাখা পাতা। ওপরে যা বলা আছে, তার বাইরে এগুলো ফোন ছেড়ে যায় না।',
        ],
      },
      {
        id: 'others',
        title: 'অন্য কোম্পানি',
        body: [
          {
            list: [
              'Cloudflare সাইটের আসা-যাওয়ার ট্রাফিক দেশম্যাপের সার্ভার পর্যন্ত বয়ে আনে; যে কোনো নেটওয়ার্কের মতো এটিও ইন্টারনেট ঠিকানা দেখে।',
              'সতর্কবার্তা চালু করলে আপনার ব্রাউজারের পুশ সেবা তা পৌঁছে দেয়।',
              'কিছু পাতার ছোট লেখা একটি এআই সেবা (Anthropic) লেখে, শুধু সরকারি প্রকাশিত তথ্য থেকে। আপনি যা পাঠান, তা কখনো তাকে দেওয়া হয় না।',
              'আর কেউ নয়: আপনার ছবি, রিপোর্ট বা অবস্থান কোনো কোম্পানির কাছে যায় না, বিক্রিও হয় না।',
            ],
          },
        ],
      },
      {
        id: 'remove',
        title: 'কিছু মুছে ফেলতে বলা',
        body: [
          'যা এখনো অপেক্ষায়, তা আপনি নিজেই [আমার পাতা](/me) থেকে ফিরিয়ে নিতে পারেন। অনুমোদিত ছবি বা রিপোর্ট সরাতে, অ্যাকাউন্ট মুছতে, বা আপনার সম্পর্কে অন্য কিছু মুছতে [ভুল জানানোর পাতায়](/corrections) **অন্য কিছু** বেছে নিন, আর কোন জিনিস, তা লিখুন। দেশম্যাপ যোগাযোগের কোনো ঠিকানা রাখে না, তাই উত্তর দেখবেন একই ফোন থেকে সেই পাতাতেই।',
        ],
      },
    ],
    cookies: {
      name: 'কুকি',
      what: 'কী কাজে',
      kept: 'কত দিন',
      rows: {
        preview: 'সাইট যত দিন বন্ধ পরীক্ষায় আছে, তত দিন পরীক্ষকদের ঢুকতে দেয়।',
        lang: 'আপনার বেছে নেওয়া ভাষা মনে রাখে।',
        theme: 'আলো বা অন্ধকার রং, যদি আপনি বেছে নেন।',
        identity: 'ফোনের এলোমেলো পরিচয়, প্রথম কিছু পাঠানোর পর। ব্যবহার হলে মেয়াদ আবার শুরু হয়।',
        session: 'পাসকি দিয়ে সাইন ইন রাখে। সার্ভার রাখে শুধু তার ঘুলিয়ে ফেলা কপি।',
        challenge: 'পাসকি যাচাইয়ের সময় এক বারের একটি কোড।',
        join: 'ঠিক কোড দেওয়ার পর, নাম দিয়ে অ্যাকাউন্ট খোলা পর্যন্ত মনে রাখে কোন ইমেইল বা নম্বর যাচাই হয়েছে। সেটি তালাবদ্ধ থাকে, খোলা লেখায় নয়।',
        admin: 'মডারেটরকে সাইন ইন রাখে।',
      },
    },
    more: {
      label: 'আরও',
      terms: 'ব্যবহারের শর্ত',
      termsBody: 'দেশম্যাপ ব্যবহারের নিয়ম, আর আপনার পাঠানো জিনিসের নিয়ম।',
      corrections: 'ভুল চোখে পড়েছে?',
      correctionsBody: 'কোনো তথ্য ভুল মনে হলে, বা কিছু সরাতে চাইলে জানান।',
    },
  };
}

function en(signup: boolean): PrivacyContent {
  const d = (sec: number) => formatDuration(sec, 'en');
  const n = (x: number) => formatNumber(x, 'en');
  const here = positionButtons('en');
  return {
    meta: { description: 'What DeshMap learns about you, what it keeps, for how long and who sees it — in plain words.' },
    lead: 'What DeshMap learns about you, what it keeps, for how long, and who sees it. This page says what the site does today; if that changes, the page changes with it.',
    checked: `Last checked against how the site works: ${formatDate(LEGAL_CHECKED_ON, 'en')}`,
    contents: 'On this page',
    sections: [
      {
        id: 'reading',
        title: 'Reading',
        body: [
          {
            list: [
              'You need no account to read anything, and reading alone creates no identity on your phone.',
              'There are no adverts and no scripts that count visitors or follow them. Fonts, the map and every script come from DeshMap’s own server; to show a page your browser asks no other company for anything.',
              'DeshMap keeps no record of which pages you read. DeshMap’s own logs do not keep your internet address (IP).',
            ],
          },
        ],
      },
      {
        id: 'position',
        title: 'Your position',
        body: [
          {
            list: [
              'When you press “Near me”, which area you are in is worked out on your phone, from area outlines the phone downloads. Your position is not sent.',
              `When the camera or the photo screen looks for works near you, the phone asks for whole squares of the map, about ${n(MAP_SQUARE_KM)} km across, by their number. Some pages ask for the works of your union or upazila by its code. The server learns the square or the area, not where in it you are.`,
              'Your exact position is sent only when you choose it: when you place a pin on the map to show where a work is; when you choose **Also send my exact position** on an open report; or when you choose **Also send the place stored in the photo**. Otherwise the camera screen removes the place from the photo before sending it.',
              'The **Photos** form under “Have you seen this work yourself?” on a work’s page sends the photo file itself. If it has a place stored in it, the moderators see only how far from the work it was taken, and the place is deleted as soon as they decide.',
              'A position you send with a report is seen only by the moderators. It is deleted when a moderator decides, or when you withdraw the report.',
              'A pin placed to show where a work is becomes visible to everyone once a moderator approves it, because it is the place of the work, not yours.',
              // A member's position (network step 2, B32), only while sign-up is switched on.
              ...(signup
                ? [
                    `If you have joined DeshMap and are signed in, and you press **${here.now}** or turn on **${here.keep}**, your phone sends your exact position: where you are, how accurately the phone knows it, and when. The server finds your upazila and union from it. DeshMap keeps only the latest one, locked, and shows it to nobody, not even the moderators. A newer one replaces it, so no record of where you have been is kept. It is deleted when you turn **${here.keep}** off, when you delete it yourself, and when you delete your account.`,
                    'If you are not signed in, none of this applies to you: your position is sent only in the cases above, when you choose it yourself.',
                  ]
                : []),
            ],
          },
        ],
      },
      {
        id: 'photos',
        title: 'Photos',
        body: [
          {
            list: [
              'Before a photo is shown, the server makes new copies of it — the large one at most 1,600 pixels, the small one 480. The new copies carry no hidden data: no place, no phone model, no time. The file you sent is not kept.',
              'A very large photo (over 9.5 MB) is first made smaller on your phone.',
              'Once approved, the only detail shown with a photo is the day it was taken.',
              'Photos from citizens are shown only on the site, on the work’s page; DeshMap offers no file or API of photos, or of anything else.',
            ],
          },
        ],
      },
      {
        id: 'sending',
        title: 'What you send, and who sees it',
        body: [
          {
            list: [
              'Photos, reports, pins and anything else you send are seen only by you and the moderators until a moderator approves them.',
              'Once approved, everyone sees them, marked as sent by “a citizen”. Your name, account or phone is never shown. Nothing a citizen sends ever replaces the official record.',
              'A moderator is a person on the DeshMap team. They see what you sent and, if you signed in, the name you chose. They do not see your phone number, e-mail or internet address — DeshMap does not ask for them.',
              'Anything still waiting you can withdraw yourself, from [My page](/me).',
            ],
          },
        ],
      },
      {
        id: 'device',
        title: 'Your device and passkeys',
        body: [
          {
            list: [
              'The first time you send something, turn on alerts or report a mistake, the site gives this browser a random identity, in a cookie. It is not tied to your name, number or phone. It lets you see what you sent, and it holds the daily limit.',
              'To see your reports on another phone too, you can add a passkey. The key stays on your phone; the server keeps only its public half and a technical note of what kind of passkey it is. Your fingerprint, face or PIN never leaves your phone.',
              'An account holds only a name you choose. No phone number or e-mail is asked for.',
              'Signing out removes both the sign-in and the device identity from this browser.',
            ],
          },
        ],
      },
      {
        id: 'limits',
        title: 'Limits',
        body: [
          `To stop floods, one device can send ${n(SEND_LIMITS.perHour)} things an hour and ${n(SEND_LIMITS.perDay)} a day, with up to ${n(SEND_LIMITS.waiting)} waiting at once. For this the server counts requests by internet address and by device, but stores each count under a code scrambled with a secret key — never the address itself. Each count is deleted when its time is up, after ${d(KEPT.rateCountSec)} at most.`,
        ],
      },
      {
        id: 'follow',
        title: 'Following and alerts',
        body: [
          {
            list: [
              'The places and works you follow are listed on your phone. The list goes to the server only when you turn on alerts or sign in, so that alerts can reach you.',
              'Alerts are delivered through your browser’s own push service (for example Google’s for Chrome, Mozilla’s for Firefox). Each message is locked so that only your browser can read it.',
              'Turning alerts off on a phone that is not signed in deletes the list from the server.',
            ],
          },
        ],
      },
      {
        id: 'corrections',
        title: 'Reporting a mistake',
        body: ['The [corrections page](/corrections) asks for no name, phone number or e-mail. Requests are read by the DeshMap team, are not shown on the site, and are kept. You see what happened on the same page, from the same phone.'],
      },
      {
        id: 'kept',
        title: 'How long things are kept',
        body: [
          {
            list: [
              `A photo uploaded but never sent: ${d(KEPT.unsentUploadSec)}.`,
              `Photo files that were withdrawn, rejected or taken down: ${d(KEPT.decidedFilesSec)}, then they are deleted. A note that something was sent and what was decided stays.`,
              `A device identity that never sent or followed anything: deleted after ${d(KEPT.idleIdentitySec)} unused.`,
              'Approved photos and reports: kept and shown until taken down.',
              `A sign-in on one browser: ${d(KEPT.sessionSec)}.`,
              `Limit counts: ${d(KEPT.rateCountSec)} at most.`,
              `Locked (encrypted) backups of the database and the photos: ${d(KEPT.backupSec)}.`,
              'The moderators’ record of decisions, and correction requests: kept.',
            ],
          },
        ],
      },
      {
        id: 'cookies',
        title: 'Cookies and what stays on your phone',
        body: [
          'DeshMap sets only its own cookies: none for adverts or tracking, and none from anyone else.',
          { slot: 'cookies' },
          'In the browser’s own storage, on your phone only: what you follow, recent searches, the last area you looked at, your answers to the live map’s permission questions, and pages saved for use without internet. Except as said above, they never leave the phone.',
        ],
      },
      {
        id: 'others',
        title: 'Other companies',
        body: [
          {
            list: [
              'Cloudflare carries the site’s traffic to and from DeshMap’s server; like any network, it sees internet addresses.',
              'If you turn on alerts, your browser’s push service delivers them.',
              'Short texts on some pages are written by an AI service (Anthropic), from published government records only. Nothing you send is ever given to it.',
              'No one else: your photos, reports and position go to no company, and are never sold.',
            ],
          },
        ],
      },
      {
        id: 'remove',
        title: 'Asking for something to be deleted',
        body: [
          'Anything still waiting you can withdraw yourself, from [My page](/me). To have an approved photo or report taken down, an account deleted, or anything else about you removed, choose **Something else** on the [corrections page](/corrections) and say which item it is. DeshMap keeps no contact details, so you will see the answer on that page, from the same phone.',
        ],
      },
    ],
    cookies: {
      name: 'Cookie',
      what: 'What it is for',
      kept: 'How long',
      rows: {
        preview: 'Lets testers in while the site is in private preview.',
        lang: 'Remembers the language you chose.',
        theme: 'Light or dark colours, if you chose one.',
        identity: 'The random device identity, after you first send something. Each use starts its time again.',
        session: 'Keeps you signed in with a passkey. The server keeps only a scrambled copy.',
        challenge: 'A one-time code while a passkey is checked.',
        join: 'After a right code, remembers which email or number was proved until you give a name and the account is made. It holds it locked, never in clear.',
        admin: 'Keeps a moderator signed in.',
      },
    },
    more: {
      label: 'More',
      terms: 'Terms of use',
      termsBody: 'The rules for using DeshMap, and for what you send.',
      corrections: 'Spotted a mistake?',
      correctionsBody: 'If something looks wrong, or you want something removed, tell us.',
    },
  };
}

/**
 * The page; with sign-up on (network step 2) it also says what an account keeps and how to delete it.
 * What it says about codes and Facebook follows `setup`: the sender really set for each way, and
 * whether Facebook is set up (src/lib/legal/facts.ts signupSetup).
 */
export function privacyContent(lang: Lang, signup: boolean = netSignup(), setup: SignupSetup = signupSetup()): PrivacyContent {
  const base = lang === 'bn' ? bn(signup) : en(signup);
  return signup ? withSignup(base, lang === 'bn' ? signupBn(setup) : signupEn(setup)) : base;
}

/* ───────────── network step 2: sign-up (card C13, SPEC B21–B24) ─────────────
 * Kept apart from the page above so that, with the switch off, the page is word for word as before.
 * `swap` replaces a sentence that sign-up makes untrue; it names the old sentence exactly, so a
 * change to that sentence fails the tests instead of leaving two answers on the page. The member's
 * position (B32) is card C8's, in the position part above: nothing here speaks for it. */

interface SignupWords {
  /** Said near the top while sign-up is on: these words are not final (owner, 25 Dec 2026). */
  notice: string;
  /** New parts, put in after the part named by `after`. */
  parts: { after: string; section: LegalSection }[];
  /** Sentences sign-up makes untrue: [part id, old sentence, new sentence]. */
  swap: [string, string, string][];
  /** Lines added to a part's list: at its end, or before its last line (a closing "no one else"). */
  add: [string, string[], 'end' | 'beforeLast'][];
  sessionRow: string;
}

type DeleteWords = Record<DeletedKey | WithdrawnKey | StaysKey, string>;

function withSignup(base: PrivacyContent, w: SignupWords): PrivacyContent {
  let sections = base.sections.map((s) => ({ ...s, body: [...s.body] }));
  for (const [id, old, now] of w.swap) {
    const s = sections.find((x) => x.id === id);
    const at = s ? s.body.findIndex((b) => b === old || (typeof b === 'object' && 'list' in b && b.list.includes(old))) : -1;
    if (!s || at < 0) throw new Error(`privacy: no sentence to replace in ${id}`);
    const b = s.body[at];
    s.body[at] = typeof b === 'string' ? now : 'list' in b ? { list: b.list.map((x) => (x === old ? now : x)) } : b;
  }
  for (const [id, lines, where] of w.add) {
    const s = sections.find((x) => x.id === id);
    const at = s ? s.body.findIndex((b) => typeof b === 'object' && 'list' in b) : -1;
    if (!s || at < 0) throw new Error(`privacy: no list in ${id}`);
    const { list } = s.body[at] as { list: string[] };
    s.body[at] = { list: where === 'end' ? [...list, ...lines] : [...list.slice(0, -1), ...lines, ...list.slice(-1)] };
  }
  for (const { after, section } of w.parts) {
    const at = sections.findIndex((x) => x.id === after);
    if (at < 0) throw new Error(`privacy: no part ${after}`);
    sections = [...sections.slice(0, at + 1), section, ...sections.slice(at + 1)];
  }
  return { ...base, notice: w.notice, sections, cookies: { ...base.cookies, rows: { ...base.cookies.rows, session: w.sessionRow } } };
}

/** What deletion does at once, then a lead-in line, then what stays; one line each, in ON_DELETE's order. */
function deleteLists(words: DeleteWords, staysLead: string): LegalSection['body'] {
  return [{ list: [...ON_DELETE.deleted, ...ON_DELETE.withdrawn].map((k) => words[k]) }, staysLead, { list: ON_DELETE.stays.map((k) => words[k]) }];
}

/** The ways an account can be made with, in the sheet's order; all three when none is set up (nothing is offered then). */
function waysOffered(setup: SignupSetup): ('mobile' | 'email' | 'facebook')[] {
  const ways = (['mobile', 'email', 'facebook'] as const).filter((w) => (w === 'facebook' ? setup.facebook : setup[w] !== null));
  return ways.length ? ways : ['mobile', 'email', 'facebook'];
}

/** "a, b or c" in the page's language. */
function anyOf(items: string[], or: string): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${or} ${items[items.length - 1]}`;
}

function signupBn(setup: SignupSetup): SignupWords {
  const d = (sec: number) => formatDuration(sec, 'bn');
  const n = (x: number) => formatNumber(x, 'bn');
  const wayWords = { mobile: 'বাংলাদেশের একটি মোবাইল নম্বর', email: 'একটি ইমেইল ঠিকানা', facebook: 'Facebook দিয়ে ঢোকা' };
  const offered = waysOffered(setup);
  const opener =
    offered.length > 1
      ? `অ্যাকাউন্ট খুলতে এর যেকোনো একটি লাগে: ${anyOf(offered.map((w) => wayWords[w]), 'বা')}। যেকোনো একটিই যথেষ্ট।`
      : `অ্যাকাউন্ট খুলতে লাগে ${wayWords[offered[0]]}।`;
  // How a code reaches a person by one way: only the sender really set for it is named.
  const how = { email: { by: 'ইমেইলে', what: 'আপনার ইমেইল ঠিকানা' }, mobile: { by: 'মোবাইলের বার্তায়', what: 'আপনার নম্বর' } };
  const delivery = (way: 'email' | 'mobile'): string => {
    const dv = setup[way];
    const h = how[way];
    if (!dv) return `${h.by} কোড এখন দেওয়া হচ্ছে না।`;
    if (dv.kind === 'screen') return `এই প্রিভিউতে ${h.by} কোনো কোড পাঠানো হয় না: কোডটি পর্দাতেই দেখানো হয়। তাই ${h.what} দেশম্যাপের বাইরে কেউ দেখে না।`;
    if (dv.kind === 'file') return `এই পরীক্ষার সার্ভারে ${h.by} কোনো কোড পাঠানো হয় না: কোডটি সার্ভারের একটি ফাইলে লেখা হয়। তাই ${h.what} দেশম্যাপের বাইরে কেউ দেখে না।`;
    return `${h.by} কোড পৌঁছে দেয় ${dv.name}। শুধু সেই একটি বার্তার জন্য ${dv.name} ${h.what} আর বার্তাটি দেখে, আর নিজের নিয়মে নিজের ঠিক করা সময় পর্যন্ত রাখে। দেশম্যাপ ${dv.name}-কে আর কিছু দেয় না।`;
  };
  const services = (['email', 'mobile'] as const).flatMap((way) => {
    const dv = setup[way];
    return dv?.kind === 'service' ? [`${how[way].by} ঢোকার কোড পৌঁছে দেয় ${dv.name}। [ঢোকার কোড](/privacy#codes) দেখুন।`] : [];
  });
  return {
    notice: 'অ্যাকাউন্ট আর ঢোকা নিয়ে এই পাতার অংশগুলো নতুন। এই লেখা চূড়ান্ত নয়; একজন আইনজীবীর পর্যালোচনা এখনো বাকি।',
    parts: [
      {
        after: 'sending',
        section: {
          id: 'account',
          title: 'আপনার অ্যাকাউন্ট',
          body: [
            `${opener} পাসকি দিয়েও অ্যাকাউন্ট খোলা যায়। তারপর চাওয়া হয় একটি নাম, যা আপনি নিজে বাছেন, আর চাইলে একটি এলাকা, যা আপনি নিজে খুঁজে বেছে নেন।`,
            {
              list: [
                'নম্বর, ইমেইল বা Facebook পরিচয় রাখা হয় **তালাবদ্ধ** করে: ডেটাবেস থেকে আলাদা রাখা একটি গোপন চাবি ছাড়া তা পড়া যায় না, তাই শুধু ডেটাবেসের একটি কপি দিয়ে কারও নম্বর বা ইমেইল জানা যায় না। পাশে থাকে একটি গোপন চাবিতে বানানো চিহ্ন, যা দিয়ে ঢোকার সময় অ্যাকাউন্টটি খুঁজে পাওয়া যায়।',
                'এগুলো রাখা হয় আপনাকে ঢোকার কোড পাঠাতে, যাতে আপনি আবার ঢুকতে পারেন। ঢোকার কোড ছাড়া দেশম্যাপ এগুলোতে আর কিছু পাঠায় না।',
                'আপনার নম্বর, ইমেইল বা Facebook পরিচয় আর কাউকে দেখানো হয় না — কোনো পাতায় নয়, মডারেটরদের কাছেও নয়। [আমার পাতায়](/me) শুধু আপনি দেখেন নম্বর বা ইমেইলের ছোট করা রূপ, যেমন r•••@example.com বা 01•••••••89; Facebook-এর এমন কোনো রূপ নেই। এই ছোট রূপটি তালাবদ্ধ নয়, যেমন আছে তেমনই রাখা হয়। পুরো নম্বর বা ইমেইল আর কখনো কোনো পর্দায় দেখানো হয় না।',
                'আপনার নাম, যত দিন না সদস্যদের পাতা খোলে, শুধু আপনি আর মডারেটররা দেখেন। যে এলাকা বাছেন, তা অনুসরণ করা হয়, অন্য যেকোনো অনুসরণ করা জায়গার মতো, আর শুধু আপনাকে দেখানো হয়।',
                'আপনার অবস্থান নিয়ে দেশম্যাপ কী রাখে, তা লেখা আছে [আপনার অবস্থান](/privacy#position) অংশে।',
              ],
            },
          ],
        },
      },
      {
        after: 'account',
        section: {
          id: 'codes',
          title: 'ঢোকার কোড',
          body: [
            {
              list: [
                `ইমেইল বা নম্বর দিয়ে ঢুকতে চাইলে দেশম্যাপ তার জন্য ${n(CODE_FACTS.digits)} সংখ্যার একটি কোড বানায়। কোডটি চলে ${d(CODE_FACTS.validSec)}, আর ${n(CODE_FACTS.tries)} বারের বেশি চেষ্টা করা যায় না। সার্ভার কোডটি নিজে রাখে না, রাখে শুধু তার এমন একটি গোপন চিহ্ন, যা থেকে কোডটি ফেরানো যায় না; কোড ব্যবহার হলে, বা ফুরোনোর ${d(CODE_FACTS.keptAfterEndSec)} পরে, তা মুছে যায়।`,
                delivery('email'),
                delivery('mobile'),
                'দেশম্যাপ কখনো ফোন করে কোড চায় না। কোড কাউকে বলবেন না।',
              ],
            },
          ],
        },
      },
      // Only when signing in with Facebook is set up; #delete-account below does not depend on it.
      ...(setup.facebook
        ? [
            {
              after: 'codes',
              section: {
                id: 'facebook',
                title: 'Facebook দিয়ে ঢোকা',
                body: [
                  {
                    list: [
                      'দেশম্যাপ Facebook-এর কাছে চায় শুধু সাধারণ প্রোফাইলের অনুমতি (public_profile), আর কোনো ইমেইল চায় না। তাই Facebook-এর নিজের পর্দায় লেখা থাকতে পারে যে দেশম্যাপ আপনার সাধারণ প্রোফাইল পাবে; কিন্তু দেশম্যাপ আপনার নাম, ছবি বা বন্ধুদের তালিকা পড়ে না, রাখেও না।',
                      'আপনি রাজি হলে Facebook দেশম্যাপকে একটি চাবি (অ্যাকসেস টোকেন) দেয়। দেশম্যাপ তা একবারই ব্যবহার করে: শুধু Facebook-কে জিজ্ঞেস করতে, কোন Facebook অ্যাকাউন্ট দিয়ে ঢোকা হলো আর চাবিটি দেশম্যাপের জন্যই বানানো কি না। তারপর চাবিটি ফেলে দেওয়া হয়; তা কোথাও রাখা হয় না।',
                      'দেশম্যাপ রাখে শুধু সেই নম্বরটি, যা Facebook আপনাকে শুধু দেশম্যাপের জন্য দেয়, দুই রূপে: একটি গোপন চাবিতে বানানো চিহ্ন, যা দিয়ে ঢোকার সময় আপনার অ্যাকাউন্ট খুঁজে পাওয়া যায়, আর একটি তালাবদ্ধ কপি।',
                      'Facebook জানে যে আপনি Facebook দিয়ে দেশম্যাপে ঢুকেছেন।',
                      'Facebook-এর সেটিংস থেকে দেশম্যাপ সরালে দেশম্যাপের অ্যাকাউন্ট বা তার রাখা কিছু মোছে না। মুছতে চাইলে [অ্যাকাউন্ট মোছা](/privacy#delete-account) দেখুন।',
                    ],
                  },
                ],
              },
            },
          ]
        : []),
      {
        after: 'others',
        section: {
          id: 'delete-account',
          title: 'অ্যাকাউন্ট মোছা',
          body: [
            'নিজের অ্যাকাউন্ট আপনি নিজেই মুছতে পারেন: ঢুকুন, [আমার পাতা](/me) খুলুন, **অ্যাকাউন্ট মুছুন** চাপুন, আর কী হবে তা পড়ে নিশ্চিত করুন। সঙ্গে সঙ্গে যা হয়:',
            ...deleteLists(
              {
                account: 'অ্যাকাউন্ট আর তার নাম মুছে যায়।',
                ways: 'ঢোকার সব উপায় মুছে যায়: তালাবদ্ধ নম্বর, ইমেইল আর Facebook পরিচয়।',
                passkeys: 'এই অ্যাকাউন্টের পাসকি মুছে যায়।',
                position: 'অ্যাকাউন্টের সঙ্গে রাখা অবস্থান মুছে যায়।',
                follows: 'অ্যাকাউন্টের অনুসরণ আর বেছে নেওয়া এলাকা মুছে যায়।',
                sessions: 'সব ফোন ও কম্পিউটার থেকে আপনি বেরিয়ে যান।',
                codes: 'এর জন্য পাঠানো যে কোড বাকি ছিল, তা মুছে যায়।',
                waiting: 'যা পাঠিয়েছিলেন আর এখনো অপেক্ষায় আছে, তা ফিরিয়ে নেওয়া হয়, যেমন আপনি নিজে [আমার পাতা](/me) থেকে ফেরাতে পারতেন।',
                approved: 'অনুমোদিত ছবি ও রিপোর্ট থেকে যায়, কারণ সেগুলো কাজটি নিয়ে সবার জন্য খোলা তথ্যের অংশ; আপনার সঙ্গে সেগুলোর কোনো যোগ আর থাকে না।',
                decisions: 'মডারেটরদের সিদ্ধান্তের খাতা থেকে যায়, অ্যাকাউন্ট ছাড়া।',
                device: 'এই ব্রাউজারের নিজস্ব পরিচয়টি কোনো অ্যাকাউন্ট নয়, তাই থেকে যায় (আর কোনো মডারেটর সেটি আটকে দিয়ে থাকলে সেই আটকও থাকে); বের হলে তা মুছে যায়।',
                corrections: 'ভুল জানানোর অনুরোধ থেকে যায়, যেমন সবসময় থাকে।',
                alerts: 'এই ফোনে সতর্কবার্তা চালু থাকলে তা আসতে থাকে, যত দিন না আপনি বন্ধ করেন।',
                refused: 'কোনো মডারেটর আপনাকে আটকে দিয়ে থাকলে আপনার নম্বর, ইমেইল বা Facebook পরিচয়ের শুধু চিহ্নটুকু রাখা হয়, যাতে সেগুলো দিয়ে আবার অ্যাকাউন্ট খোলা না যায়। নম্বর বা ইমেইল নিজে রাখা হয় না।',
                backups: `তালা দেওয়া ব্যাকআপে আগের কপি থাকে সবচেয়ে বেশি ${d(KEPT.backupSec)}, তারপর মুছে যায়।`,
              },
              'যা থেকে যায়:',
            ),
          ],
        },
      },
    ],
    swap: [
      [
        'sending',
        'মডারেটর দেশম্যাপ দলের একজন মানুষ। তিনি দেখেন আপনি কী পাঠিয়েছেন, আর আপনি সাইন ইন করে থাকলে আপনার বেছে নেওয়া নাম। আপনার ফোন নম্বর, ই-মেইল বা ইন্টারনেট ঠিকানা তিনি দেখেন না — দেশম্যাপ এগুলো চায়ও না।',
        'মডারেটর দেশম্যাপ দলের একজন মানুষ। তিনি দেখেন আপনি কী পাঠিয়েছেন, আর আপনি ঢুকে থাকলে আপনার বেছে নেওয়া নাম। আপনার ফোন নম্বর, ইমেইল, Facebook পরিচয় বা ইন্টারনেট ঠিকানা তিনি দেখেন না।',
      ],
      [
        'device',
        'অ্যাকাউন্টে থাকে শুধু আপনার বেছে নেওয়া একটি নাম। ফোন নম্বর বা ই-মেইল চাওয়া হয় না।',
        'পাসকি দিয়ে খোলা অ্যাকাউন্টে থাকে শুধু আপনার বেছে নেওয়া একটি নাম। নম্বর, ইমেইল বা Facebook দিয়ে খোলা অ্যাকাউন্টে কী থাকে, তা লেখা আছে [আপনার অ্যাকাউন্ট](/privacy#account) অংশে।',
      ],
      // While sign-up is on the page speaks the sheet's words: ঢোকা / বের হওয়া, ইমেইল, সঠিক অবস্থান (C17 item 6, m2).
      [
        'position',
        'আপনার ঠিক অবস্থান যায় শুধু তখন, যখন আপনি নিজে বেছে নেন: কাজের জায়গা দেখাতে মানচিত্রে পিন বসালে; খোলা রিপোর্টে **আমার সঠিক অবস্থানও পাঠান** বেছে নিলে; বা ছবির সঙ্গে **ছবিতে লেখা স্থানও পাঠান** বেছে নিলে। তা না বাছলে ক্যামেরার পাতায় ফোন ছবি থেকে জায়গাটি মুছে তারপর পাঠায়।',
        'আপনার সঠিক অবস্থান যায় শুধু তখন, যখন আপনি নিজে বেছে নেন: কাজের জায়গা দেখাতে মানচিত্রে পিন বসালে; খোলা রিপোর্টে **আমার সঠিক অবস্থানও পাঠান** বেছে নিলে; বা ছবির সঙ্গে **ছবিতে লেখা স্থানও পাঠান** বেছে নিলে। তা না বাছলে ক্যামেরার পাতায় ফোন ছবি থেকে জায়গাটি মুছে তারপর পাঠায়।',
      ],
      [
        'device',
        'সাইন আউট করলে এই ব্রাউজার থেকে সাইন ইন আর ফোনের পরিচয় দুটোই মুছে যায়।',
        '**বের হোন** চাপলে এই ব্রাউজারে ঢুকে থাকা শেষ হয়, আর ফোনের পরিচয়ও মুছে যায়।',
      ],
      [
        'follow',
        'আপনি যে এলাকা বা কাজ অনুসরণ করেন, তার তালিকা থাকে আপনার ফোনে। সতর্কবার্তা চালু করলে বা সাইন ইন করলে তবেই তালিকাটি সার্ভারে যায়, যাতে সতর্কবার্তা আপনার কাছে পৌঁছায়।',
        'আপনি যে এলাকা বা কাজ অনুসরণ করেন, তার তালিকা থাকে আপনার ফোনে। সতর্কবার্তা চালু করলে বা ঢুকলে তবেই তালিকাটি সার্ভারে যায়, যাতে সতর্কবার্তা আপনার কাছে পৌঁছায়।',
      ],
      [
        'follow',
        'সাইন ইন না করা ফোনে সতর্কবার্তা বন্ধ করলে তালিকাটি সার্ভার থেকে মুছে যায়।',
        'না ঢুকে থাকা ফোনে সতর্কবার্তা বন্ধ করলে তালিকাটি সার্ভার থেকে মুছে যায়।',
      ],
      [
        'corrections',
        '[ভুল জানানোর পাতা](/corrections) নাম, ফোন নম্বর বা ই-মেইল চায় না। পাঠানো অনুরোধ দেশম্যাপ দল পড়ে, সাইটে দেখানো হয় না, আর রেখে দেওয়া হয়। কী হলো, তা আপনি একই ফোন থেকে সেই পাতাতেই দেখতে পান।',
        '[ভুল জানানোর পাতা](/corrections) নাম, ফোন নম্বর বা ইমেইল চায় না। পাঠানো অনুরোধ দেশম্যাপ দল পড়ে, সাইটে দেখানো হয় না, আর রেখে দেওয়া হয়। কী হলো, তা আপনি একই ফোন থেকে সেই পাতাতেই দেখতে পান।',
      ],
      ['kept', `একটি ব্রাউজারে সাইন ইন: ${d(KEPT.sessionSec)}।`, `একটি ব্রাউজারে ঢুকে থাকা: ${d(KEPT.sessionSec)}।`],
      [
        'remove',
        'যা এখনো অপেক্ষায়, তা আপনি নিজেই [আমার পাতা](/me) থেকে ফিরিয়ে নিতে পারেন। অনুমোদিত ছবি বা রিপোর্ট সরাতে, অ্যাকাউন্ট মুছতে, বা আপনার সম্পর্কে অন্য কিছু মুছতে [ভুল জানানোর পাতায়](/corrections) **অন্য কিছু** বেছে নিন, আর কোন জিনিস, তা লিখুন। দেশম্যাপ যোগাযোগের কোনো ঠিকানা রাখে না, তাই উত্তর দেখবেন একই ফোন থেকে সেই পাতাতেই।',
        'যা এখনো অপেক্ষায়, তা আপনি নিজেই [আমার পাতা](/me) থেকে ফিরিয়ে নিতে পারেন। অ্যাকাউন্ট মুছতে [অ্যাকাউন্ট মোছা](/privacy#delete-account) দেখুন। অনুমোদিত ছবি বা রিপোর্ট সরাতে, বা আপনার সম্পর্কে অন্য কিছু মুছতে [ভুল জানানোর পাতায়](/corrections) **অন্য কিছু** বেছে নিন, আর কোন জিনিস, তা লিখুন। উত্তর দেখবেন একই ফোন থেকে সেই পাতাতেই।',
      ],
    ],
    add: [
      [
        'kept',
        [
          'অ্যাকাউন্ট, তার তালাবদ্ধ নম্বর, ইমেইল বা Facebook পরিচয়, নাম আর এলাকা: আপনি অ্যাকাউন্ট না মোছা পর্যন্ত।',
          `ঢোকার কোডের গোপন চিহ্ন: কোড ব্যবহার হলে, বা ফুরোনোর ${d(CODE_FACTS.keptAfterEndSec)} পরে, মুছে যায়। একটি ইমেইল বা নম্বরে কোডের সীমাও ওপরের সীমার মতোই গোনা হয়, তার গোপন চিহ্নের নামে।`,
          'প্রতিদিন কতগুলো কোড ইমেইলে আর কতগুলো মোবাইলের বার্তায় গেল, আর প্রতিটি উপায়ে কতগুলো অ্যাকাউন্ট খোলা হলো: শুধু সংখ্যা, কোনো ঠিকানা বা নম্বর ছাড়া; এগুলো রেখে দেওয়া হয়।',
        ],
        'end',
      ],
      ['others', [...services, ...(setup.facebook ? ['Facebook দিয়ে ঢুকলে Facebook। [Facebook দিয়ে ঢোকা](/privacy#facebook) দেখুন।'] : [])], 'beforeLast'],
    ],
    sessionRow: 'আপনাকে ঢুকিয়ে রাখে — পাসকি, কোড বা Facebook, যেভাবেই ঢোকেন। সার্ভার রাখে শুধু তার এমন একটি চিহ্ন, যা থেকে কুকিটি ফেরানো যায় না।',
  };
}

function signupEn(setup: SignupSetup): SignupWords {
  const d = (sec: number) => formatDuration(sec, 'en');
  const n = (x: number) => formatNumber(x, 'en');
  const wayWords = { mobile: 'a Bangladesh mobile number', email: 'an email address', facebook: 'signing in with Facebook' };
  const offered = waysOffered(setup);
  const opener =
    offered.length > 1
      ? `To make an account DeshMap asks for one of these: ${anyOf(offered.map((w) => wayWords[w]), 'or')}. Any one is enough.`
      : `To make an account DeshMap asks for ${wayWords[offered[0]]}.`;
  const how = { email: { by: 'by email', what: 'your email address' }, mobile: { by: 'by text message', what: 'your number' } };
  const delivery = (way: 'email' | 'mobile'): string => {
    const dv = setup[way];
    const h = how[way];
    if (!dv) return `Codes ${h.by} are not offered at present.`;
    if (dv.kind === 'screen') return `In this preview no code is sent ${h.by}: the code is shown on the screen instead, so nobody outside DeshMap sees ${h.what}.`;
    if (dv.kind === 'file') return `On this test server no code is sent ${h.by}: the code is written to a file on the server, so nobody outside DeshMap sees ${h.what}.`;
    return `Codes ${h.by} are delivered by ${dv.name}. ${dv.name} sees ${h.what} and the message, for that one message, and keeps them for its own time under its own rules. DeshMap gives ${dv.name} nothing else.`;
  };
  const services = (['email', 'mobile'] as const).flatMap((way) => {
    const dv = setup[way];
    return dv?.kind === 'service' ? [`${dv.name} delivers sign-in codes ${how[way].by}. See [Sign-in codes](/privacy#codes).`] : [];
  });
  return {
    notice: 'The parts of this page about accounts and signing in are new. This wording is not final; a lawyer’s review is still to come.',
    parts: [
      {
        after: 'sending',
        section: {
          id: 'account',
          title: 'Your account',
          body: [
            `${opener} An account can also be made with a passkey. Then it asks for a name you choose yourself and, if you like, an area you look up and choose yourself.`,
            {
              list: [
                'The number, email address or Facebook identity is kept **locked**: it cannot be read without a secret key that is kept apart from the database, so a copy of the database alone shows nobody’s number or email. Beside it is a mark made with a secret key, which finds the account when you sign in.',
                'They are kept to send you sign-in codes, so that you can sign in again. DeshMap sends nothing to them but sign-in codes.',
                'Nobody else is shown your number, email address or Facebook identity — not on any page, and not the moderators. On [My page](/me) only you see a shortened form of a number or email address, such as r•••@example.com or 01•••••••89; Facebook has none. That shortened form is kept as it is, not locked. The whole number or email address is never shown on any screen again.',
                'Until members’ pages open, your name is seen only by you and the moderators. The area you choose is followed for you, like any place you follow, and is shown only to you.',
                'What DeshMap keeps about your position is under [Your position](/privacy#position).',
              ],
            },
          ],
        },
      },
      {
        after: 'account',
        section: {
          id: 'codes',
          title: 'Sign-in codes',
          body: [
            {
              list: [
                `When you sign in with an email address or a number, DeshMap makes a code of ${n(CODE_FACTS.digits)} digits for it. The code works for ${d(CODE_FACTS.validSec)}, with ${n(CODE_FACTS.tries)} tries at most. The server does not keep the code itself, only a secret mark of it from which the code cannot be worked out; that is deleted once the code is used, or ${d(CODE_FACTS.keptAfterEndSec)} after it runs out.`,
                delivery('email'),
                delivery('mobile'),
                'DeshMap never phones you to ask for a code. Do not tell your code to anyone.',
              ],
            },
          ],
        },
      },
      // Only when signing in with Facebook is set up; #delete-account below does not depend on it.
      ...(setup.facebook
        ? [
            {
              after: 'codes',
              section: {
                id: 'facebook',
                title: 'Signing in with Facebook',
                body: [
                  {
                    list: [
                      'DeshMap asks Facebook only for the basic public profile permission (public_profile), and for no email. So Facebook’s own screen may say that DeshMap will get your public profile; but DeshMap does not read or keep your name, picture or friends.',
                      'When you say yes, Facebook gives DeshMap a key (an access token). DeshMap uses it once, only to ask Facebook which Facebook account signed in and whether the key was made for DeshMap. Then the key is dropped; it is stored nowhere.',
                      'DeshMap keeps only the number Facebook gives you for DeshMap alone, in two forms: a mark made with a secret key, which finds your account when you sign in, and a locked copy.',
                      'Facebook knows that you signed in to DeshMap with Facebook.',
                      'Removing DeshMap in your Facebook settings does not delete your DeshMap account or anything it keeps. To delete them, see [Deleting your account](/privacy#delete-account).',
                    ],
                  },
                ],
              },
            },
          ]
        : []),
      {
        after: 'others',
        section: {
          id: 'delete-account',
          title: 'Deleting your account',
          body: [
            'You can delete your account yourself: sign in, open [My page](/me), press **Delete account**, read what will happen and confirm. At once:',
            ...deleteLists(
              {
                account: 'The account and its name are deleted.',
                ways: 'Every way to sign in is deleted: the locked number, email address and Facebook identity.',
                passkeys: 'The account’s passkeys are deleted.',
                position: 'The position kept with the account is deleted.',
                follows: 'The account’s follows and its chosen area are deleted.',
                sessions: 'You are signed out on every phone and computer.',
                codes: 'Any sign-in code still open for it is deleted.',
                waiting: 'What you sent that is still waiting is withdrawn, as you could do yourself from [My page](/me).',
                approved: 'Approved photos and reports stay, because they are part of the public picture of a work; nothing links them to you any more.',
                decisions: 'The moderators’ record of decisions stays, without the account.',
                device: 'This browser’s device identity is not the account, so it stays (and so does a moderator’s block on it, if there is one); signing out removes it.',
                corrections: 'Correction requests stay, as they always do.',
                alerts: 'Alerts turned on on this phone keep coming until you turn them off.',
                refused: 'If a moderator blocked you, only the marks of your number, email address or Facebook identity are kept, so that they cannot make a new account. The number or email address itself is not kept.',
                backups: `Older copies stay in the locked backups for ${d(KEPT.backupSec)} at most, then they are deleted.`,
              },
              'What stays:',
            ),
          ],
        },
      },
    ],
    swap: [
      [
        'sending',
        'A moderator is a person on the DeshMap team. They see what you sent and, if you signed in, the name you chose. They do not see your phone number, e-mail or internet address — DeshMap does not ask for them.',
        'A moderator is a person on the DeshMap team. They see what you sent and, if you signed in, the name you chose. They do not see your phone number, email address, Facebook identity or internet address.',
      ],
      [
        'device',
        'An account holds only a name you choose. No phone number or e-mail is asked for.',
        'An account made with a passkey holds only a name you choose. What an account made with a number, an email address or Facebook holds is under [Your account](/privacy#account).',
      ],
      [
        'remove',
        'Anything still waiting you can withdraw yourself, from [My page](/me). To have an approved photo or report taken down, an account deleted, or anything else about you removed, choose **Something else** on the [corrections page](/corrections) and say which item it is. DeshMap keeps no contact details, so you will see the answer on that page, from the same phone.',
        'Anything still waiting you can withdraw yourself, from [My page](/me). To delete your account, see [Deleting your account](/privacy#delete-account). To have an approved photo or report taken down, or anything else about you removed, choose **Something else** on the [corrections page](/corrections) and say which item it is. You will see the answer on that page, from the same phone.',
      ],
    ],
    add: [
      [
        'kept',
        [
          'An account, its locked number, email address or Facebook identity, its name and area: until you delete the account.',
          `The secret mark of a sign-in code: deleted once the code is used, or ${d(CODE_FACTS.keptAfterEndSec)} after it runs out. The limits on codes for one email address or number are counted like the limits above, under its secret mark.`,
          'How many codes went by email and by text each day, and how many accounts were made each way: numbers only, with no address or number; these are kept.',
        ],
        'end',
      ],
      ['others', [...services, ...(setup.facebook ? ['Facebook, if you sign in with Facebook. See [Signing in with Facebook](/privacy#facebook).'] : [])], 'beforeLast'],
    ],
    sessionRow: 'Keeps you signed in — after a passkey, a code or Facebook. The server keeps only a mark of it, from which the cookie cannot be worked out.',
  };
}
