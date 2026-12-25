// The words of /about, in both languages: what DeshMap is and what it is not, in plain words.
// Server-only prose (docs/ARCHITECTURE.md "i18n"). Every statement here is one the product keeps:
// docs/SPEC.md (what it does), CLAUDE.md "Hard rules" (location honesty, indicators, privacy).

import 'server-only';
import type { Lang } from '@/lib/i18n';

export interface AboutContent {
  meta: { description: string };
  lead: string;
  forTitle: string;
  forWho: { title: string; body: string }[];
  isTitle: string;
  is: string[];
  isNotTitle: string;
  isNot: { title: string; body: string }[];
  howTitle: string;
  how: { title: string; body: string }[];
  howMore: string;
  privacyTitle: string;
  privacy: string[];
  /** In place of the last of them while people's posts are on (network step 3). */
  privacyPosts: string;
  privacyMore: string;
  creditsTitle: string;
  credits: string;
  creditsMore: string;
  more: { corrections: string; correctionsBody: string; data: string; dataBody: string };
}

const bn: AboutContent = {
  meta: {
    description: 'দেশম্যাপ খুলে দেখুন আপনার এলাকায় সরকার কী পরিকল্পনা করছে, কোন কাজের টেন্ডার চলছে, কী তৈরি হচ্ছে আর কী শেষ হয়েছে — সহজ বাংলায়।',
  },
  lead: 'দেশম্যাপ খুলে দেখুন আপনার এলাকায় সরকার কী কাজের পরিকল্পনা করছে, কোনটির টেন্ডার চলছে, কী তৈরি হচ্ছে আর কী শেষ হয়েছে — কী কাজ, কোথায়, কে করছে, কত টাকায়, কবে নাগাদ — সহজ বাংলায়।',
  forTitle: 'কাদের জন্য',
  forWho: [
    { title: 'এলাকার মানুষ', body: 'যিনি জানতে চান পাশের রাস্তা, স্কুল বা নলকূপের কাজ কোন পর্যায়ে — সাধারণ অ্যান্ড্রয়েড ফোনে, কম ইন্টারনেটেও।' },
    { title: 'সাংবাদিক ও নাগরিক সংগঠন', body: 'যাঁরা নিজের এলাকার সরকারি কাজের খোঁজ রাখেন, প্রশ্ন করেন, তথ্য মিলিয়ে দেখেন।' },
    { title: 'ঠিকাদার', body: 'যাঁরা আশপাশে খোলা টেন্ডার খুঁজছেন।' },
  ],
  isTitle: 'দেশম্যাপ যা',
  is: [
    'সরকারের নিজের প্রকাশ করা তথ্য — এক জায়গায়, মানচিত্রে, সহজ ভাষায়।',
    'প্রতিটি তথ্যের পাশে মূল সরকারি পাতার লিংক, যাতে নিজে মিলিয়ে দেখতে পারেন।',
    'জায়গা কতটা নিশ্চিত, তা সব সময় বলা — নিশ্চিত না হলে মানচিত্রে পিন বসানো হয় না।',
    'বিনা মূল্যে, কোনো অ্যাকাউন্ট ছাড়াই পড়া যায় — একবারে একটি জায়গা বা একটি কাজ। দেশম্যাপের সংকলন নামানো বা অন্য কাজে ব্যবহারের জন্য দেওয়া হয় না; প্রতিটি রেকর্ডে তার মূল সরকারি পাতার লিংক থাকে।',
  ],
  isNotTitle: 'দেশম্যাপ যা নয়',
  isNot: [
    {
      title: 'সরকারি ওয়েবসাইট নয়',
      body: 'কোনো সরকারি অফিস দেশম্যাপ চালায় না। এখানে দরপত্র জমা দেওয়া বা অভিযোগ দাখিল করা যায় না — সেগুলো সরকারের নিজের ওয়েবসাইটে করতে হয়।',
    },
    {
      title: 'কারও বিরুদ্ধে অভিযোগ নয়',
      body: '“একটিই দর জমা পড়েছে” বা “সময় পেরিয়েছে” জাতীয় নোট প্রকাশিত তথ্য থেকে পাওয়া তথ্য মাত্র, কোনো অনিয়মের প্রমাণ নয়। প্রতিটির পাশে হিসাবের নিয়ম আর মূল পাতার লিংক থাকে।',
    },
    {
      title: 'সম্পূর্ণ নয়',
      body: 'যা কোথাও প্রকাশিত হয়নি, তা এখানেও নেই। অনেক কাজ শেষ হয়েছে কি না, সরকারি পাতাতেই লেখা থাকে না — দেশম্যাপ তখন সেটাই বলে।',
    },
    {
      title: 'সীমানার সরকারি মানচিত্র নয়',
      body: 'এলাকার সীমানা নেওয়া হয়েছে পরিসংখ্যানের কাজে বানানো খোলা তথ্য থেকে; জমি বা সীমানা নিয়ে কোনো সিদ্ধান্তে এটি ব্যবহার করবেন না।',
    },
  ],
  howTitle: 'কীভাবে তৈরি হয়',
  how: [
    { title: 'কপি নেওয়া', body: 'প্রতি রাতে সরকারি ওয়েবসাইট থেকে সংগ্রহ করা তথ্যের একটি কপি নেওয়া হয় — ই-জিপি, ইউনিয়ন ও উপজেলার ওয়েবসাইট, আর বার্ষিক উন্নয়ন কর্মসূচি। নতুন টেন্ডার আসে প্রতি ঘণ্টায়।' },
    { title: 'এক কাজ, এক গল্প', body: 'একই কাজের পরিকল্পনা, টেন্ডার আর চুক্তি জোড়া লাগিয়ে একটি কাজ হিসেবে দেখানো হয়।' },
    { title: 'জায়গা খোঁজা', body: 'কাজটি কোথায় হচ্ছে, তা খোঁজা হয় জিপিএস, সড়ক নম্বর আর লেখার ভেতরের জায়গার নাম থেকে — কেনার অফিসের ঠিকানা থেকে নয়।' },
    { title: 'মিলিয়ে দেখা', body: 'সংখ্যাগুলো উৎসের সঙ্গে মিলিয়ে দেখা হয়। কোনো যাচাই ব্যর্থ হলে নতুন তথ্য দেখানো হয় না, আগের দিনেরটাই থাকে।' },
  ],
  howMore: 'তথ্য কোথা থেকে আসে, জায়গা কতটা নিশ্চিত আর কী জানা নেই — বিস্তারিত “তথ্য কোথা থেকে আসে” পাতায়।',
  privacyTitle: 'আপনার গোপনীয়তা',
  privacy: [
    'পড়ার জন্য কোনো অ্যাকাউন্ট লাগে না।',
    '“আমার কাছে” চাপলে আপনার অবস্থান আপনার ফোনেই থাকে: আপনি কোন এলাকায় আছেন, তা ফোনেই বের করা হয়, আমাদের কাছে পাঠানো হয় না।',
    'আপনি নিজে কোনো ছবি বা তথ্য জমা দিলে, মডারেটরের অনুমোদনের আগ পর্যন্ত তা শুধু আপনি আর মডারেটররা দেখতে পান।',
  ],
  privacyPosts:
    'পোস্ট বা মন্তব্য করলেই সবাই দেখতে পান, আপনার বেছে নেওয়া নামে। কোনো কাজ ঠিক কোথায় তা জানালে, মডারেটরের অনুমোদনের আগ পর্যন্ত তা শুধু আপনি আর মডারেটররা দেখতে পান।',
  privacyMore: 'গোপনীয়তার পুরো কথা',
  creditsTitle: 'কৃতজ্ঞতা',
  credits:
    'কাজের তথ্য সরকারের: ই-জিপি, ইউনিয়ন ও উপজেলার ওয়েবসাইট, বার্ষিক উন্নয়ন কর্মসূচি। সড়কের রেখা এলজিইডির। এলাকার সীমানা বাংলাদেশ পরিসংখ্যান ব্যুরো, OCHA আর geoBoundaries-এর। পটভূমির মানচিত্র © OpenStreetMap-এর অবদানকারীরা (ODbL), টাইল Protomaps-এর।',
  creditsMore: 'সব উৎস ও তাদের শর্ত',
  more: {
    corrections: 'ভুল চোখে পড়েছে?',
    correctionsBody: 'কোনো তথ্য ভুল মনে হলে, বা কোনো নোটের জবাব দিতে চাইলে জানান।',
    data: 'তথ্য কোথা থেকে আসে',
    dataBody: 'উৎস, কত দিন পরপর হালনাগাদ হয়, আর জায়গা কতটা নিশ্চিত।',
  },
};

const en: AboutContent = {
  meta: {
    description: 'Open DeshMap and see what the government is planning, tendering, building and has finished where you live — in plain Bangla and English.',
  },
  lead: 'Open DeshMap and see what the government is planning, tendering, building and has finished where you live — what, where, who, how much and by when — in plain words.',
  forTitle: 'Who it is for',
  forWho: [
    { title: 'People where they live', body: 'Anyone who wants to know what is happening with the road, school or tube-well nearby — on an ordinary Android phone, even on slow internet.' },
    { title: 'Journalists and civic groups', body: 'People who follow government work in their area, ask questions and check the facts.' },
    { title: 'Contractors', body: 'Firms looking for open tenders nearby.' },
  ],
  isTitle: 'What DeshMap is',
  is: [
    'The government’s own published information — in one place, on a map, in plain words.',
    'A link to the official source page beside every fact, so you can check it yourself.',
    'Always saying how sure the place is — no pin on the map unless the place is exact.',
    'Free to read without an account — one place or one work at a time. DeshMap’s compilation is not offered for download or reuse; every record links to its official source page.',
  ],
  isNotTitle: 'What DeshMap is not',
  isNot: [
    {
      title: 'Not a government website',
      body: 'No government office runs DeshMap. You cannot submit a tender or file a complaint here — those happen on the government’s own websites.',
    },
    {
      title: 'Not an accusation',
      body: 'Notes such as “only one bid was received” or “overdue” are facts from published data, not findings of wrongdoing. Each shows how it is worked out and links to its source.',
    },
    {
      title: 'Not complete',
      body: 'What was never published anywhere is not here either. For many works no official page says whether they are finished — and DeshMap says exactly that.',
    },
    {
      title: 'Not an official map of boundaries',
      body: 'Place outlines come from open datasets made for statistics; do not use them to decide anything about land or borders.',
    },
  ],
  howTitle: 'How it is made',
  how: [
    { title: 'A copy', body: 'Every night DeshMap takes a copy of the information collected from government websites — e-GP, union and upazila websites, and the Annual Development Programme. New tenders arrive every hour.' },
    { title: 'One work, one story', body: 'The plan, the tender and the contract of the same work are joined and shown as one work.' },
    { title: 'Finding the place', body: 'Where the work happens is found from GPS, road codes and place names in the text — not from the buying office’s address.' },
    { title: 'Checking', body: 'The numbers are checked against the source. If a check fails, the new data is not shown and the previous day’s stays.' },
  ],
  howMore: 'Where the data comes from, how sure the places are and what is not known — all on the “Where this information comes from” page.',
  privacyTitle: 'Your privacy',
  privacy: [
    'You need no account to read anything.',
    'When you press “Near me”, your location stays on your phone: which area you are in is worked out on the phone and never sent to us.',
    'If you send a photo or a report yourself, only you and the moderators can see it until a moderator approves it.',
  ],
  privacyPosts:
    'As soon as you post or comment, everybody sees it, under the name you choose. If you show where a work is, only you and the moderators can see it until a moderator approves it.',
  privacyMore: 'The full privacy page',
  creditsTitle: 'Credits',
  credits:
    'The works come from the government: e-GP, union and upazila websites, the Annual Development Programme. Road lines are LGED’s. Place outlines are from the Bangladesh Bureau of Statistics, OCHA and geoBoundaries. The basemap is © OpenStreetMap contributors (ODbL), with tiles by Protomaps.',
  creditsMore: 'All sources and their terms',
  more: {
    corrections: 'Spotted a mistake?',
    correctionsBody: 'If something looks wrong, or you want to reply to a note, tell us.',
    data: 'Where this information comes from',
    dataBody: 'The sources, how often they are refreshed, and how sure the places are.',
  },
};

export const ABOUT_CONTENT: Record<Lang, AboutContent> = { bn, en };
