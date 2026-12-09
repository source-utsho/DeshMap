// The words of /corrections, in both languages. Long prose lives with its route, not in a message
// namespace (docs/ARCHITECTURE.md "i18n"). Server only: the page and its form render on the server.

import 'server-only';
import type { Lang } from '@/lib/i18n';
import type { RequestError, Role, Topic } from './request';

export interface CorrectionsContent {
  intro: string;
  sourceHeading: string;
  sourceBody: string[];
  oursHeading: string;
  oursBody: string;
  oursList: string[];
  replyHeading: string;
  replyBody: string[];
  formHeading: string;
  formPrivacy: string;
  about: string;
  aboutIndicator: string;
  recordLabel: string;
  recordHint: string;
  topicLabel: string;
  topics: Record<Topic, string>;
  roleLabel: string;
  roles: Record<Role, string>;
  messageLabel: string;
  messageHint: string;
  submit: string;
  sentTitle: string;
  sentBody: string;
  errors: Record<RequestError | 'rate' | 'blocked', string>;
  nextHeading: string;
  nextBody: string[];
  mineHeading: string;
  status: Record<'new' | 'accepted' | 'rejected' | 'done', string>;
  backToWork: string;
}

const bn: CorrectionsContent = {
  intro:
    'দেশম্যাপ সরকারি রেকর্ডে যা প্রকাশিত হয়েছে, তা-ই দেখায়। কিছু জিনিস দেশম্যাপ নিজে বের করে — কাজটি কোথায়, কী ধরনের কাজ, সহজ শিরোনাম, কোন রেকর্ডগুলো মিলে একটি কাজ, আর লক্ষ করার মতো তথ্য। কোথাও ভুল দেখলে এখানে জানান।',
  sourceHeading: 'সরকারি রেকর্ডেই ভুল থাকলে',
  sourceBody: [
    'টাকার অঙ্ক, তারিখ, প্রতিষ্ঠানের নাম বা কাজের অবস্থা যেভাবে সরকারি পাতায় লেখা, দেশম্যাপ ঠিক সেভাবেই দেখায়। এগুলো বদলাতে পারে শুধু যে অফিস রেকর্ডটি প্রকাশ করেছে।',
    'প্রতিটি কাজের পাতায় সরকারি পাতার লিংক আর অফিসের যোগাযোগের তথ্য (যেমন প্রকাশিত) আছে। সরকারি পাতা ঠিক হলে দেশম্যাপও পরের হালনাগাদে ঠিক হয়ে যায় — টেন্ডার প্রতি ঘণ্টায়, বাকি সব প্রতি রাতে।',
  ],
  oursHeading: 'দেশম্যাপের ভুল হলে',
  oursBody: 'এগুলো দেশম্যাপ নিজে নিয়ম মেনে বের করে, তাই ভুল হতে পারে। নিচের ফর্মে জানান:',
  oursList: [
    'কাজটি কোথায় — মানচিত্রে জায়গা বা "এই উপজেলার কোথাও" জাতীয় লেখা',
    'কাজের ধরন বা সহজ শিরোনাম',
    'কয়েকটি রেকর্ড ভুল করে একটি কাজ হিসেবে জোড়া, বা একটি কাজ দুই ভাগে',
    'লক্ষ করার মতো তথ্যের সংখ্যা',
  ],
  replyHeading: 'লক্ষ করার মতো তথ্য নিয়ে জবাব',
  replyBody: [
    '"একটিই দর জমা পড়েছে", "শেষ হওয়ার তারিখ পেরিয়েছে" — এগুলো প্রকাশিত সংখ্যা থেকে নির্দিষ্ট নিয়মে বের করা তথ্য। এগুলো কোনো অনিয়মের প্রমাণ নয়।',
    'আপনি যদি সেই অফিস বা প্রতিষ্ঠানের হন এবং কিছু ব্যাখ্যা করতে চান, বা সংখ্যাটি ভুল মনে করেন, নিচের ফর্মে লিখুন।',
  ],
  formHeading: 'ভুল জানানোর ফর্ম',
  formPrivacy: 'আপনার নাম, ফোন নম্বর বা ইমেইল চাওয়া হয় না। আপনি যা লিখবেন তা শুধু দেশম্যাপের পর্যালোচকরা দেখবেন।',
  about: 'যে কাজ নিয়ে লিখছেন',
  aboutIndicator: 'যে তথ্য নিয়ে লিখছেন: {name}',
  recordLabel: 'রেকর্ড নম্বর বা টেন্ডার আইডি (জানা থাকলে)',
  recordHint: 'যেমন C-520801 বা 449328। কাজের পাতার নিচে "এই কাজের সরকারি রেকর্ড" অংশে পাবেন।',
  topicLabel: 'কী নিয়ে লিখছেন',
  topics: {
    place: 'কাজের জায়গা',
    type_or_headline: 'কাজের ধরন বা শিরোনাম',
    money_or_dates: 'টাকা, তারিখ বা অবস্থা',
    firm_or_office: 'প্রতিষ্ঠান বা অফিস',
    records_joined: 'রেকর্ড ভুলভাবে জোড়া',
    indicator: 'লক্ষ করার মতো তথ্য',
    other: 'অন্য কিছু',
  },
  roleLabel: 'আপনি কে',
  roles: {
    resident: 'এলাকার বাসিন্দা',
    official: 'সংশ্লিষ্ট অফিসের কর্মকর্তা',
    firm: 'সংশ্লিষ্ট প্রতিষ্ঠানের লোক',
    journalist: 'সাংবাদিক বা গবেষক',
    other: 'অন্য কেউ',
  },
  messageLabel: 'কী ভুল, আর ঠিকটা কী',
  messageHint: '১০ থেকে ১০০০ অক্ষর। যা জানেন, কীভাবে জানেন — যেমন "রাস্তাটি পাশের ইউনিয়নে, আমি রোজ এই পথে যাই"।',
  submit: 'পাঠান',
  sentTitle: 'ধন্যবাদ, পেয়েছি।',
  sentBody: 'একজন পর্যালোচক এটি পড়বেন। ঠিক করার মতো হলে কাজের পাতায় তা দেখা যাবে।',
  errors: {
    message_short: 'আরেকটু লিখুন: অন্তত ১০ অক্ষর।',
    message_long: 'লেখাটি ১০০০ অক্ষরের মধ্যে রাখুন।',
    record: 'রেকর্ড নম্বরটি চেনা গেল না। কাজের পাতা থেকে কপি করুন, বা ঘরটি খালি রাখুন।',
    invalid: 'ফর্মটি ঠিকমতো পূরণ হয়নি। আবার চেষ্টা করুন।',
    rate: 'অল্প সময়ে অনেকবার পাঠানো হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।',
    blocked: 'এই ডিভাইস থেকে এখন পাঠানো যাচ্ছে না।',
  },
  nextHeading: 'পাঠানোর পরে কী হয়',
  nextBody: [
    'দেশম্যাপের পর্যালোচকরা প্রতিটি অনুরোধ পড়েন। দেশম্যাপের নিজের ভুল হলে তা ঠিক করা হয়; সরকারি রেকর্ডের ভুল হলে কাজের পাতায় তা উল্লেখ করা হতে পারে।',
    'আপনাকে আলাদা করে উত্তর দেওয়া সম্ভব না-ও হতে পারে, কারণ আমরা যোগাযোগের কোনো তথ্য রাখি না। এই ডিভাইস থেকে পাঠানো অনুরোধের অবস্থা নিচে দেখা যাবে।',
  ],
  mineHeading: 'এই ডিভাইস থেকে পাঠানো',
  status: { new: 'পড়ার অপেক্ষায়', accepted: 'গৃহীত', rejected: 'গৃহীত হয়নি', done: 'ঠিক করা হয়েছে' },
  backToWork: 'কাজের পাতায় ফিরে যান',
};

const en: CorrectionsContent = {
  intro:
    'DeshMap shows what the official records publish. A few things DeshMap works out itself — where a work is, what kind of work it is, the plain headline, which records make up one work, and the facts worth noticing. If something is wrong, tell us here.',
  sourceHeading: 'When the official record is wrong',
  sourceBody: [
    'Amounts, dates, firm names and the status of a work are shown exactly as the official page states them. Only the office that published the record can change them.',
    'Every work page links to its official pages and shows the office’s contact details as published. When the official page is corrected, DeshMap follows at its next update — tenders every hour, everything else every night.',
  ],
  oursHeading: 'When DeshMap is wrong',
  oursBody: 'These are worked out by DeshMap with fixed rules, so they can be wrong. Tell us with the form below:',
  oursList: [
    'Where the work is — its place on the map, or a note like “somewhere in this upazila”',
    'The type of work or the plain headline',
    'Records wrongly joined into one work, or one work split in two',
    'The numbers behind a fact worth noticing',
  ],
  replyHeading: 'Replying to a fact worth noticing',
  replyBody: [
    '“Only one bid was received”, “past its planned finish date” — these are facts worked out from published numbers by fixed rules. None of them is evidence of wrongdoing.',
    'If you are with the office or the firm and want to explain, or you think the numbers are wrong, write to us with the form below.',
  ],
  formHeading: 'Report a mistake',
  formPrivacy: 'We do not ask for your name, phone number or e-mail. What you write is read only by DeshMap’s moderators.',
  about: 'The work you are writing about',
  aboutIndicator: 'The fact you are writing about: {name}',
  recordLabel: 'Record number or tender ID (if you know it)',
  recordHint: 'For example C-520801 or 449328. It is under “Official records of this work” on the work’s page.',
  topicLabel: 'What it is about',
  topics: {
    place: 'Where the work is',
    type_or_headline: 'Type of work or headline',
    money_or_dates: 'Amounts, dates or status',
    firm_or_office: 'The firm or the office',
    records_joined: 'Records wrongly joined',
    indicator: 'A fact worth noticing',
    other: 'Something else',
  },
  roleLabel: 'Who you are',
  roles: {
    resident: 'I live in the area',
    official: 'I work at the office concerned',
    firm: 'I am with the firm concerned',
    journalist: 'Journalist or researcher',
    other: 'Someone else',
  },
  messageLabel: 'What is wrong, and what is right',
  messageHint: '10 to 1,000 characters. Say what you know and how you know it — e.g. “the road is in the next union, I use it every day”.',
  submit: 'Send',
  sentTitle: 'Thank you, we have it.',
  sentBody: 'A moderator will read it. If something needs fixing, the work’s page will show it.',
  errors: {
    message_short: 'Please write a little more: at least 10 characters.',
    message_long: 'Please keep it within 1,000 characters.',
    record: 'That record number was not recognised. Copy it from the work’s page, or leave the box empty.',
    invalid: 'The form was not filled in properly. Please try again.',
    rate: 'Too many requests in a short time. Please try again later.',
    blocked: 'Requests cannot be sent from this device at the moment.',
  },
  nextHeading: 'What happens next',
  nextBody: [
    'DeshMap’s moderators read every request. When DeshMap made the mistake, it is fixed; when the official record is wrong, the work’s page may say so.',
    'We may not be able to answer you directly, because we keep no contact details. The status of what you sent from this device is shown below.',
  ],
  mineHeading: 'Sent from this device',
  status: { new: 'Waiting to be read', accepted: 'Accepted', rejected: 'Not accepted', done: 'Fixed' },
  backToWork: 'Back to the work',
};

export function correctionsContent(lang: Lang): CorrectionsContent {
  return lang === 'bn' ? bn : en;
}
