// The words of /privacy, in both languages: what DeshMap learns about a person, what it keeps, for
// how long and who sees it. Server-only prose (docs/ARCHITECTURE.md "i18n"). Every sentence was
// checked against the code, not the docs; the numbers come from src/lib/legal/facts.ts, which a
// test holds to the code that enforces them. A change to what the site does changes this page.

import 'server-only';
import type { LegalSection } from '@/components/legal/LegalDoc';
import { formatDate, formatDuration, formatNumber } from '@/lib/format';
import type { Lang } from '@/lib/i18n';
import { netSignup } from '@/lib/switches';
import { KEPT, LEGAL_CHECKED_ON, MAP_SQUARE_KM, SEND_LIMITS, type CookieKey } from '@/lib/legal/facts';

export interface PrivacyContent {
  meta: { description: string };
  lead: string;
  checked: string;
  contents: string;
  sections: LegalSection[];
  cookies: { name: string; what: string; kept: string; rows: Record<CookieKey, string> };
  more: { label: string; terms: string; termsBody: string; corrections: string; correctionsBody: string };
}

function bn(signup: boolean): PrivacyContent {
  const d = (sec: number) => formatDuration(sec, 'bn');
  const n = (x: number) => formatNumber(x, 'bn');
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
                    'দেশম্যাপে যোগ দেওয়ার পর এলাকা বাছার সময় **আমি এখন যেখানে আছি** চাপলে ফোন আপনার ঠিক অবস্থান পাঠায়: আপনি কোথায়, ফোন তা কত নিখুঁতভাবে জানে, আর কখন। সার্ভার তা থেকে আপনার উপজেলা ও ইউনিয়ন বের করে। দেশম্যাপ রাখে শুধু সর্বশেষটি, তালাবদ্ধ করে, আর কাউকে দেখায় না, মডারেটরদেরও না। নতুনটি এলে আগেরটি মুছে যায়, তাই আপনি কোথায় কোথায় ছিলেন তার কোনো হিসাব থাকে না। অ্যাকাউন্ট মুছে দিলে এটিও মুছে যায়।',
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
        join: 'সঠিক কোড দেওয়ার পর, নাম দিয়ে অ্যাকাউন্ট খোলা পর্যন্ত মনে রাখে কোন ইমেইল বা নম্বর যাচাই হয়েছে। সেটি তালাবদ্ধ থাকে, খোলা লেখায় নয়।',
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
                    'If you have joined DeshMap and press **Where I am now** while choosing your area, your phone sends your exact position: where you are, how accurately the phone knows it, and when. The server finds your upazila and union from it. DeshMap keeps only the latest one, locked, and shows it to nobody, not even the moderators. A newer one replaces it, so no record of where you have been is kept. It is deleted when you delete your account.',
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

/** `signup`: whether network sign-up is switched on (DESHMAP_NET_SIGNUP), which adds what members send. */
export function privacyContent(lang: Lang, signup: boolean = netSignup()): PrivacyContent {
  return lang === 'bn' ? bn(signup) : en(signup);
}
