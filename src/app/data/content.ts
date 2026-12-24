// The words of /data, "Where this information comes from", in both languages. Long prose lives
// here, server-only, not in the message catalog (docs/ARCHITECTURE.md "i18n"): only the page itself
// needs it. Plain text throughout: no markup.
//
// Facts here come from docs/DATA.md and docs/SPEC.md §12; numbers that change nightly (works,
// shares by precision) are read live by the page, not written here. Card ND1 (owner, 24 Dec 2026):
// no download, no API, no reuse licence for DeshMap's own compilation; each source's credit stays.

import 'server-only';
import type { Lang } from '@/lib/i18n';

export interface Item {
  title: string;
  body: string;
}

export interface Source {
  name: string;
  what: string;
  /** The source's terms, and the credit it asks for. */
  terms: string;
  url: string;
}

export interface DataContent {
  meta: { description: string };
  lead: string;
  facts: { works: string; built: string; sources: string };
  nav: { label: string; sources: string; refresh: string; locations: string; limits: string; reuse: string };
  sources: {
    title: string;
    intro: string;
    what: string;
    terms: string;
    odbl: string;
    list: Source[];
  };
  refresh: { title: string; intro: string; items: Item[] };
  locations: {
    title: string;
    officeDistrict: string;
    findsTitle: string;
    finds: string[];
    badgesIntro: string;
    chartTitle: string;
    chartNote: (total: string) => string;
    share: (count: string) => string;
    precision: Record<1 | 2 | 3 | 4 | 5 | 6, string>;
    notDrawnTitle: string;
    notDrawn: string[];
    accuracy: string;
  };
  limits: { title: string; intro: string; items: Item[] };
  reuse: { title: string; body: string[] };
  more: { corrections: string; correctionsBody: string; about: string; aboutBody: string };
}

const SOURCES_URLS = {
  egp: 'https://www.eprocure.gov.bd',
  portal: 'https://bangladesh.gov.bd',
  adp: 'https://plandiv.gov.bd',
  imed: 'https://imed.gov.bd',
  wb: 'https://projects.worldbank.org',
  bppa: 'https://bppa.gov.bd',
  aiib: 'https://www.aiib.org',
  erd: 'https://erd.gov.bd',
  ddm: 'https://ddm.gov.bd',
  lged: 'https://www.lged.gov.bd',
  codab: 'https://data.humdata.org/dataset/cod-ab-bgd',
  geoboundaries: 'https://www.geoboundaries.org',
  codps: 'https://data.humdata.org/dataset/cod-ps-bgd',
  osm: 'https://www.openstreetmap.org/copyright',
  banbeis: 'https://banbeis.gov.bd',
  dghs: 'https://dghs.gov.bd',
  lgedEdu: 'https://data.humdata.org/dataset/42908dc9-6a5f-4947-9048-f8f97da749a1',
  nsdi: 'https://www.sob.gov.bd',
  protomaps: 'https://protomaps.com',
  fonts: 'https://openfontlicense.org',
};

const bn: DataContent = {
  meta: {
    description: 'দেশম্যাপের তথ্য কোথা থেকে আসে, কত দিন পরপর হালনাগাদ হয়, কাজের জায়গা কতটা নিশ্চিত, আর কী জানা নেই।',
  },
  lead: 'দেশম্যাপে যা দেখেন, তার সবই সরকার বা দাতা সংস্থার প্রকাশ করা তথ্য। এই পাতায় আছে তথ্য কোথা থেকে আসে, কত দিন পরপর হালনাগাদ হয়, কাজের জায়গা কতটা নিশ্চিত, আর কোথায় সাবধান থাকবেন।',
  facts: { works: 'মোট কাজ', built: 'তথ্য শেষ তৈরি', sources: 'উৎস' },
  nav: {
    label: 'এই পাতায়',
    sources: 'তথ্যের উৎস',
    refresh: 'কখন হালনাগাদ হয়',
    locations: 'জায়গা কীভাবে জানা যায়',
    limits: 'যা জানা নেই',
    reuse: 'তথ্য নিয়ে ব্যবহার',
  },
  sources: {
    title: 'তথ্য কোথা থেকে আসে',
    intro: 'প্রতিটি কাজের পাতায় তার মূল সরকারি পাতার লিংক থাকে, যাতে আপনি নিজে মিলিয়ে দেখতে পারেন। উৎসগুলো, আর প্রতিটি উৎস যে কৃতজ্ঞতা বা শর্তের কথা বলে:',
    what: 'কী নেওয়া হয়',
    terms: 'শর্ত ও কৃতজ্ঞতা',
    odbl: 'পটভূমির মানচিত্র, আর কাজের পাতায় দেখানো কিছু জায়গার অবস্থান, OpenStreetMap থেকে: © OpenStreetMap-এর অবদানকারীরা, Open Database License (ODbL) লাইসেন্সে।',
    list: [
      { name: 'বাংলাদেশ ই-জিপি (eprocure.gov.bd), বাংলাদেশ পাবলিক প্রকিউরমেন্ট অথরিটি', what: 'টেন্ডার, চুক্তি, বার্ষিক ক্রয় পরিকল্পনা, কাজের অবস্থা', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.egp },
      { name: 'ইউনিয়ন ও উপজেলার ওয়েবসাইট (জাতীয় তথ্য বাতায়ন)', what: 'স্থানীয় পরিষদের কাজ', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.portal },
      { name: 'বার্ষিক উন্নয়ন কর্মসূচি ও সংশোধিত কর্মসূচি (পরিকল্পনা কমিশন)', what: 'উন্নয়ন প্রকল্প, প্রতি বছরের বরাদ্দ', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.adp },
      { name: 'একনেকের অনুমোদনের চিঠি (পরিকল্পনা বিভাগ)', what: 'কোন প্রকল্প কবে, কত টাকায় অনুমোদন পেল', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.adp },
      { name: 'সরকারি সংস্থাগুলোর প্রকাশ করা প্রকল্প তালিকা', what: 'এক একটি সংস্থার চলমান ও শেষ হওয়া প্রকল্প', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.imed },
      { name: 'বৈদেশিক সাহায্য তথ্য ব্যবস্থা (অর্থনৈতিক সম্পর্ক বিভাগ, ইআরডি)', what: 'বিদেশি ঋণ ও অনুদানের প্রকল্প', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.erd },
      { name: 'বাংলাদেশ পাবলিক প্রকিউরমেন্ট অথরিটি (বিপিপিএ)', what: 'চুক্তির প্রতিবেদন ও কার্যাদেশের নোটিশ', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.bppa },
      { name: 'দুর্যোগ ব্যবস্থাপনা অধিদপ্তর, জেলা ত্রাণ অফিস ও উপজেলা প্রকল্প বাস্তবায়ন অফিস', what: 'ত্রাণ আর কাজের বিনিময়ে খাদ্য বা টাকার প্রকল্পের বরাদ্দের আদেশ ও নোটিশ', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.ddm },
      { name: 'বিশ্বব্যাংক', what: 'বিশ্বব্যাংকের অর্থায়নে চুক্তি ও চুক্তি দেওয়ার নোটিশ', terms: 'বিশ্বব্যাংকের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.wb },
      { name: 'এশীয় অবকাঠামো বিনিয়োগ ব্যাংক (এআইআইবি) ও ইসলামী উন্নয়ন ব্যাংক (আইএসডিবি)', what: 'তাদের অর্থায়নে চুক্তি ও চুক্তি দেওয়ার নোটিশ', terms: 'ব্যাংক দুটির প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.aiib },
      { name: 'এলজিইডির সড়ক তথ্যভান্ডার', what: 'সড়কের রেখা', terms: 'এলজিইডির প্রকাশ করা তথ্য', url: SOURCES_URLS.lged },
      { name: 'প্রশাসনিক সীমানা COD-AB (বাংলাদেশ পরিসংখ্যান ব্যুরো, OCHA, HDX)', what: 'বিভাগ, জেলা, উপজেলা ও সিটি কর্পোরেশনের সীমানা ও কোড', terms: 'CC BY-IGO; কৃতজ্ঞতা: BBS/OCHA', url: SOURCES_URLS.codab },
      { name: 'geoBoundaries (উৎস: বাংলাদেশ পরিসংখ্যান ব্যুরো, OCHA ROAP)', what: 'ইউনিয়ন ও পৌরসভার সীমানা', terms: 'CC BY 3.0 IGO; কৃতজ্ঞতা: geoBoundaries', url: SOURCES_URLS.geoboundaries },
      { name: 'জনসংখ্যা COD-PS, ২০২২ সালের শুমারি (BBS, UNFPA, US Census Bureau, HDX)', what: 'জনপ্রতি টাকার হিসাব', terms: 'CC BY-IGO', url: SOURCES_URLS.codps },
      { name: 'OpenStreetMap-এর অবদানকারীরা', what: 'পটভূমির মানচিত্রের তথ্য; কাজের শিরোনামে লেখা জায়গার নাম ও অবস্থান (অবস্থান দেখানো হয় শুধু কাজের পাতায়)', terms: 'ODbL 1.0; কৃতজ্ঞতা: © OpenStreetMap-এর অবদানকারীরা', url: SOURCES_URLS.osm },
      { name: 'বাংলাদেশ শিক্ষাতথ্য ও শিক্ষা পরিসংখ্যান ব্যুরো (BANBEIS)', what: 'শিক্ষাপ্রতিষ্ঠানের নামের তালিকা — শিরোনামে লেখা নামটি উপজেলায় একটিই কি না, তা দেখতে', terms: 'সরকারের প্রকাশ করা তথ্য', url: SOURCES_URLS.banbeis },
      { name: 'স্বাস্থ্য অধিদপ্তর (DGHS)', what: 'সরকারি স্বাস্থ্যকেন্দ্রের নাম ও অবস্থান — নামটি উপজেলায় একটিই কি না দেখতে; আরেকটি তালিকা একই জায়গা দেখালে তবেই পিন; অবস্থান দেখানো হয় শুধু কাজের পাতায়', terms: 'সরকারের প্রকাশ করা তথ্য', url: SOURCES_URLS.dghs },
      { name: 'বাংলাদেশ জরিপ অধিদপ্তরের জাতীয় ভূ-তথ্য অবকাঠামো (এনএসডিআই)', what: 'স্কুল, মাদ্রাসা, স্বাস্থ্যকেন্দ্র, বাজার ও পরিষদের নাম ও অবস্থান — আরেকটি তালিকা একই জায়গা দেখালে তবেই পিন; অবস্থান দেখানো হয় শুধু কাজের পাতায়', terms: 'সরকারের প্রকাশ করা তথ্য; পুনর্ব্যবহারের লাইসেন্স বলা নেই', url: SOURCES_URLS.nsdi },
      { name: 'এলজিইডির শিক্ষাপ্রতিষ্ঠানের জরিপ (HDX, OCHA ROAP)', what: 'স্কুলের নাম, শিরোনামের জায়গা চিনতে; অবস্থান দেখানো হয় না', terms: 'HDX-এ লাইসেন্স “অন্যান্য”', url: SOURCES_URLS.lgedEdu },
      { name: 'Protomaps', what: 'পটভূমির মানচিত্রের টাইল ও নকশা', terms: 'কোড BSD-3-Clause; টাইলের তথ্য OpenStreetMap (ODbL)', url: SOURCES_URLS.protomaps },
      { name: 'Noto Sans Bengali, Inter, IBM Plex Mono', what: 'অক্ষর', terms: 'SIL Open Font License 1.1', url: SOURCES_URLS.fonts },
    ],
  },
  refresh: {
    title: 'কত দিন পরপর হালনাগাদ হয়',
    intro: 'প্রতিটি কাজের পাতায় লেখা থাকে তার উৎসের পাতা শেষ কবে পড়া হয়েছে।',
    items: [
      { title: 'নতুন টেন্ডার: প্রতি ঘণ্টায়', body: 'ই-জিপিতে নতুন প্রকাশিত বা বদলানো টেন্ডার এক ঘণ্টার মধ্যে এখানে আসে। তবে নতুন টেন্ডারের জায়গা পরদিন পর্যন্ত “স্থান জানা নেই” দেখাতে পারে।' },
      { title: 'বাকি সব: প্রতি রাতে', body: 'চুক্তি, পরিকল্পনা, স্থানীয় পরিষদের কাজ, প্রকল্প, কাজের জায়গা, এলাকার হিসাব আর নোট প্রতি রাতে নতুন করে তৈরি হয়।' },
      { title: 'উৎস যখন প্রকাশ করে', body: 'দেশম্যাপ নিজে কোনো তথ্য বানায় না। একটি অফিস যত দিন কিছু প্রকাশ না করে, তত দিন তা এখানেও আসে না। এডিপির বই আসে বছরে একবার (সংশোধিত বই আরেকবার); দাতা সংস্থার তালিকা আর সংস্থার প্রকল্প তালিকা আসে তারা যখন হালনাগাদ করে।' },
    ],
  },
  locations: {
    title: 'কাজের জায়গা কীভাবে জানা যায়, আর কতটা নিশ্চিত',
    officeDistrict:
      'ই-জিপির রেকর্ডে যে জেলার নাম থাকে, সেটি কেনার অফিসের জেলা — কাজটি কোথায় হচ্ছে তা নয়। ঢাকার একটি অফিস সিলেটে রাস্তা বানাতে পারে। তাই দেশম্যাপ কাজের জায়গা খোঁজে অন্য জায়গা থেকে।',
    findsTitle: 'জায়গা যেখান থেকে আসে',
    finds: [
      'ই-জিপিতে লেখা জিপিএস অবস্থান।',
      'এলজিইডির সড়ক নম্বর, যদি সড়কটি সড়ক-মানচিত্রে পাওয়া যায়।',
      'শিরোনাম, লটের বিবরণ আর চুক্তির পাতায় লেখা জায়গার নাম — ১৭,৫০০-র বেশি বানানের তালিকার সঙ্গে মিলিয়ে, অফিসের জেলার ভেতরে, আর কেবল তখনই, যখন একটিমাত্র জায়গার সঙ্গে মেলে।',
      'স্থানীয় পরিষদের কাজ: যে ইউনিয়ন বা উপজেলার ওয়েবসাইটে কাজটি প্রকাশিত।',
    ],
    badgesIntro:
      'প্রতিটি কাজের পাশে একটি চিহ্ন বলে দেয় জায়গাটি কতটা নিশ্চিত। মানচিত্রে পিন বা রেখা আঁকা হয় শুধু প্রথম দুই ধাপে; বাকিগুলোতে পুরো এলাকা ছায়া দিয়ে দেখানো হয় — এলাকার মাঝখানে বানানো কোনো পিন কখনো নয়।',
    chartTitle: 'দেশের সব কাজ, জায়গা কতটা নিশ্চিত সেই অনুযায়ী',
    chartNote: (total) => `মোট ${total}টি কাজ। একটি কাজের কয়েকটি জায়গা থাকলে সবচেয়ে নিশ্চিতটি গোনা হয়েছে।`,
    share: (count) => `${count}টি কাজ`,
    precision: {
      1: 'ই-জিপিতে লেখা জিপিএস, অথবা মডারেটরের অনুমোদিত নাগরিকের পিন।',
      2: 'সড়ক নম্বর থেকে সড়কটি মানচিত্রে পাওয়া গেছে।',
      3: 'ইউনিয়ন বা ওয়ার্ড জানা।',
      4: 'উপজেলা, সিটি কর্পোরেশন বা পৌরসভা জানা।',
      5: 'শুধু জেলা জানা।',
      6: 'রেকর্ড থেকে দেশম্যাপ জায়গা বুঝতে পারেনি (প্রায়ই রেকর্ডে শুধু অফিস বা শহরের নাম থাকে)। কাজটি দেখানো হয় কেনার অফিসের জেলার তালিকায়, “স্থান জানা নেই” লিখে।',
    },
    notDrawnTitle: 'যা পিন বা রেখা হিসেবে আঁকা হয় না',
    notDrawn: [
      'একই জিপিএস বিন্দু যদি ভিন্ন ভিন্ন ইউনিয়নের অনেক কাজে বসানো থাকে — সেটি অফিসের ঠিকানা, কাজের জায়গা নয়।',
      'দুই দশমিক ঘর পর্যন্ত লেখা জিপিএস (প্রায় ১ কিলোমিটারের ভুল)।',
      'যে উপজেলার নাম লেখা, তার থেকে ২ কিলোমিটারের বেশি দূরের সড়ক-রেখা।',
      'লেখা থেকে পাওয়া জায়গা, যার নাম লেখার ভেতরে আসলে নেই — যেমন “মিরপুর” পড়ে “মেহেরপুর” ধরা।',
    ],
    accuracy: 'নাম মিলিয়ে পাওয়া জায়গা হাতে পড়ে যাচাই করা হয়েছে: এলোমেলোভাবে বাছা ৩০০টির মধ্যে ২৯১টি (৯৭%) ঠিক ছিল।',
  },
  limits: {
    title: 'যা জানা নেই, আর যেখানে সাবধান থাকবেন',
    intro: 'দেশম্যাপ শুধু প্রকাশিত তথ্য দেখায় — ওপরের উৎসগুলো থেকে। যা সেখানে প্রকাশ হয়নি, তা এখানেও নেই। এ ছাড়া:',
    items: [
      {
        title: 'কাজ শেষ হয়েছে কি না, প্রায়ই প্রকাশিত হয় না',
        body: 'প্রায় চার ভাগের তিন ভাগ চুক্তির বেলায় কোনো সরকারি পাতা বলে না কাজটি শেষ হয়েছে কি না। নির্ধারিত সময় পেরোনোর পর এমন কাজকে দেশম্যাপ বলে “শেষের খবর প্রকাশিত নয়” — “চলছে” বা “সময় পেরিয়েছে” নয়। “সময় পেরিয়েছে” বলা হয় কেবল তখন, যখন গত এক বছরের ভেতরের কোনো সরকারি তথ্য বলে কাজটি এখনো চলছে।',
      },
      {
        title: 'টাকার অঙ্ক',
        body: 'টেন্ডারে টাকার অঙ্ক থাকে না, তাই টেন্ডার পর্যায়ে দেখানো হয় পরিকল্পনার আনুমানিক খরচ, চুক্তির মূল্য নয়। একটি কাজ দুই উপজেলায় হলে তার পুরো মূল্য দুই উপজেলার হিসাবেই যোগ হয় — তাই পাশাপাশি এলাকাগুলোর যোগফল ওপরের এলাকার মোটের সমান হয় না।',
      },
      {
        title: 'কাজের ধরন আর সহজ শিরোনাম যন্ত্রে বানানো',
        body: 'কাজের ধরন ঠিক হয় শিরোনামের শব্দ পড়ে, নিয়ম মেনে। নিয়মগুলো আগে দেখেনি এমন ১০০টি কাজে পরীক্ষায় ৮৩টি ঠিক হয়েছে — অর্থাৎ প্রায় ছয়টির একটি ভুল হতে পারে। সহজ বাংলা শিরোনাম (যেমন “কাপাসিয়া উপজেলায় সড়কের কাজ”) ধরন আর জায়গা থেকে বানানো; মূল শিরোনাম তার নিচেই থাকে।',
      },
      {
        title: 'এক কাজের রেকর্ড জোড়া লাগানো',
        body: 'একই কাজের পরিকল্পনা, টেন্ডার আর চুক্তি নিয়ম মেনে জোড়া হয় (প্যাকেজ নম্বর, অফিস, সাল)। যেখানে দুই পথে মিলিয়ে দেখা যায়, সেখানে ৯৯.৯৭% মিলেছে। তবু কিছু চুক্তি তার পরিকল্পনার সঙ্গে জোড়া লাগেনি, আর আবার টেন্ডার হওয়া প্যাকেজ কখনো দুটি আলাদা কাজ হিসেবে দেখা যেতে পারে।',
      },
      {
        title: 'প্রতিষ্ঠানের পরিচয়',
        body: 'ই-জিপি অ্যাকাউন্ট না থাকলে প্রতিষ্ঠানকে চেনা হয় নাম দিয়ে — একই নামের দুটি প্রতিষ্ঠান এক হয়ে যেতে পারে। নিষিদ্ধ তালিকার সঙ্গে মেলানোও নাম দিয়ে; তাই দেশম্যাপ বলে “এই নামের একটি প্রতিষ্ঠান তালিকায় আছে” — সেটি প্রমাণ নয়।',
      },
      {
        title: 'এলাকার সীমানা আর নাম',
        body: 'ইউনিয়নের সীমানা উপজেলার সীমানার চেয়ে পুরোনো জরিপ থেকে নেওয়া, তাই খুব কাছে গেলে একটু বাইরে পড়তে পারে; প্রায় ৫% ইউনিয়নের সীমানা নেই। ৬৭টি ইউনিয়নের বাংলা নাম কোনো উৎসে নেই, তাই সেগুলো ইংরেজিতে দেখায়।',
      },
      {
        title: 'লেখা যেমন প্রকাশিত',
        body: 'ই-জিপির লেখা ইংরেজিতে, যেমন প্রকাশিত তেমনই। কিছু বিবরণে উৎসেই ভাঙা অক্ষর আছে। জাতীয় পরিচয়পত্রের নম্বর সব জায়গা থেকে মুছে দেওয়া হয়।',
      },
    ],
  },
  reuse: {
    title: 'এই তথ্য নিয়ে ব্যবহার',
    body: [
      'দেশম্যাপ খোঁজার জন্য: আপনার কাছের কাজ, একবারে একটি জায়গা বা একটি কাজ। দেশম্যাপের নিজের সংকলন — কোন কাজ কোথায় তা বের করা, রেকর্ডগুলো জোড়া লাগানো, সহজ শিরোনাম — নামানো বা অন্য কাজে ব্যবহারের জন্য দেওয়া হয় না। কোনো ফাইল বা এপিআই নেই।',
      'প্রতিটি রেকর্ড সরকার বা দাতা সংস্থার প্রকাশ করা তথ্য, আর প্রতিটি কাজের পাতায় মূল পাতার লিংক আছে। কোনো রেকর্ড ব্যবহার করতে চাইলে সেই মূল উৎস থেকে নিন, আর উৎসের নাম বলুন।',
      'যন্ত্র দিয়ে এই সাইট থেকে তথ্য তুলে নেওয়া (স্ক্র্যাপিং, একসঙ্গে অনেক নামানো) চলবে না। কেউ কত দ্রুত আর কত দূর পর্যন্ত পড়তে পারে, সাইট তা সীমিত রাখে।',
    ],
  },
  more: {
    corrections: 'ভুল চোখে পড়েছে?',
    correctionsBody: 'কোনো তথ্য ভুল মনে হলে, বা কোনো নোটের জবাব দিতে চাইলে জানান।',
    about: 'দেশম্যাপ সম্পর্কে',
    aboutBody: 'দেশম্যাপ কী, আর কী নয়।',
  },
};

const en: DataContent = {
  meta: {
    description: 'Where DeshMap’s information comes from, how often it is refreshed, how sure the places are, and what is not known.',
  },
  lead: 'Everything DeshMap shows was published by the Government or by a lender. This page says where it comes from, how often it is refreshed, how sure we are of where each work is, and where to be careful.',
  facts: { works: 'Works', built: 'Data last built', sources: 'Sources' },
  nav: {
    label: 'On this page',
    sources: 'Sources',
    refresh: 'How often it is refreshed',
    locations: 'How places are found',
    limits: 'Known limits',
    reuse: 'Using this information',
  },
  sources: {
    title: 'Where this information comes from',
    intro: 'Every work’s page links to the official page it came from, so you can check it yourself. The sources, and the credit or terms each one asks for:',
    what: 'What we use',
    terms: 'Terms and credit',
    odbl: 'The basemap, and the positions of some places shown on a work’s page, come from OpenStreetMap: © OpenStreetMap contributors, under the Open Database License (ODbL).',
    list: [
      { name: 'Bangladesh e-GP (eprocure.gov.bd), Bangladesh Public Procurement Authority', what: 'Tenders, contracts, annual procurement plans, contract status', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.egp },
      { name: 'Union and upazila websites (National Portal)', what: 'Local council works', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.portal },
      { name: 'Annual Development Programme and its revised programme (Planning Commission)', what: 'Development projects and each year’s allocation', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.adp },
      { name: 'ECNEC approval letters (Planning Division)', what: 'Which project was approved, when, and for how much', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.adp },
      { name: 'Project lists published by government agencies', what: 'An agency’s projects under way and finished', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.imed },
      { name: 'Aid Information Management System (Economic Relations Division, ERD)', what: 'Projects paid for by foreign loans and grants', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.erd },
      { name: 'Bangladesh Public Procurement Authority (BPPA)', what: 'Contract award reports and award notices', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.bppa },
      { name: 'Department of Disaster Management, district relief offices and upazila project implementation offices', what: 'Orders and notices allocating relief, and food- or cash-for-work schemes', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.ddm },
      { name: 'World Bank', what: 'World Bank-financed contracts and contract award notices', terms: 'Published by the World Bank; every work links to its source page', url: SOURCES_URLS.wb },
      { name: 'Asian Infrastructure Investment Bank (AIIB) and Islamic Development Bank (IsDB)', what: 'Contracts they finance and their award notices', terms: 'Published by the two banks; every work links to its source page', url: SOURCES_URLS.aiib },
      { name: 'LGED road database', what: 'Road lines', terms: 'Published by LGED', url: SOURCES_URLS.lged },
      { name: 'Administrative boundaries COD-AB (Bangladesh Bureau of Statistics, OCHA, HDX)', what: 'Outlines and codes of divisions, districts, upazilas and city corporations', terms: 'CC BY-IGO; credit: BBS/OCHA', url: SOURCES_URLS.codab },
      { name: 'geoBoundaries (from the Bangladesh Bureau of Statistics, OCHA ROAP)', what: 'Union and pourashava outlines', terms: 'CC BY 3.0 IGO; credit: geoBoundaries', url: SOURCES_URLS.geoboundaries },
      { name: 'Population COD-PS, 2022 census (BBS, UNFPA, US Census Bureau, HDX)', what: 'Taka per person', terms: 'CC BY-IGO', url: SOURCES_URLS.codps },
      { name: 'OpenStreetMap contributors', what: 'Basemap data; names and positions of places named in a work’s title (the position is shown only on the work’s page)', terms: 'ODbL 1.0; credit: © OpenStreetMap contributors', url: SOURCES_URLS.osm },
      { name: 'Bangladesh Bureau of Educational Information and Statistics (BANBEIS)', what: 'The list of institution names — to tell whether a name in a title is the only one in its upazila', terms: 'Published by the Government', url: SOURCES_URLS.banbeis },
      { name: 'Directorate General of Health Services (DGHS)', what: 'Names and positions of public health facilities — for the same check, and a pin only when another list puts the same place there; the position is shown only on the work’s page', terms: 'Published by the Government', url: SOURCES_URLS.dghs },
      { name: 'Survey of Bangladesh, National Spatial Data Infrastructure (NSDI)', what: 'Names and positions of schools, madrasas, health centres, markets and council offices — a pin only when another list puts the same place there; the position is shown only on the work’s page', terms: 'Published by the Government; no reuse licence stated', url: SOURCES_URLS.nsdi },
      { name: 'LGED education facilities survey (HDX, OCHA ROAP)', what: 'School names, to recognise places in a title; no positions are shown', terms: 'Licence “other” on HDX', url: SOURCES_URLS.lgedEdu },
      { name: 'Protomaps', what: 'Basemap tiles and style', terms: 'Code BSD-3-Clause; tile data OpenStreetMap (ODbL)', url: SOURCES_URLS.protomaps },
      { name: 'Noto Sans Bengali, Inter, IBM Plex Mono', what: 'Type', terms: 'SIL Open Font License 1.1', url: SOURCES_URLS.fonts },
    ],
  },
  refresh: {
    title: 'How often it is refreshed',
    intro: 'Every work’s page says when its source pages were last read.',
    items: [
      { title: 'New tenders: every hour', body: 'A tender published or changed on e-GP shows here within the hour. Its place may show “Place not known” until the next day.' },
      { title: 'Everything else: every night', body: 'Contracts, plans, local council works, projects, places, the totals for each area and the notes are built again every night.' },
      { title: 'When the source publishes', body: 'DeshMap makes nothing up. Until an office publishes something, it is not here either. The ADP book comes once a year (the revised book once more); the lenders’ lists and agency project lists come when they update them.' },
    ],
  },
  locations: {
    title: 'How we know where a work is, and how sure we are',
    officeDistrict:
      'The district printed on an e-GP record is the buying office’s district, not where the work happens: an office in Dhaka can build a road in Sylhet. So DeshMap looks for the place of work elsewhere.',
    findsTitle: 'Where the place comes from',
    finds: [
      'GPS coordinates typed into e-GP.',
      'An LGED road code, when the road is found in the road map.',
      'Place names written in the title, the lot description and the contract page — matched against more than 17,500 spellings, inside the office’s district, and only when exactly one place matches.',
      'Council works: the union or upazila whose website lists the work.',
    ],
    badgesIntro:
      'A badge beside every work says how sure its place is. A pin or a line is drawn only for the first two; the others shade the whole area — never a made-up pin in its middle.',
    chartTitle: 'All works, by how precisely their place is known',
    chartNote: (total) => `${total} works in all. A work with several places counts once, at its most precise.`,
    share: (count) => `${count} works`,
    precision: {
      1: 'GPS typed into e-GP, or a citizen’s pin approved by a moderator.',
      2: 'The road was found in the road map from its code.',
      3: 'The union or ward is known.',
      4: 'The upazila, city corporation or pourashava is known.',
      5: 'Only the district is known.',
      6: 'DeshMap could not tell the place from the record (often the record names only an office or a city). The work is listed under the buying office’s district, marked “Place not known”.',
    },
    notDrawnTitle: 'What is never drawn as a pin or a line',
    notDrawn: [
      'A GPS point given to many works in different unions: that is an office’s default, not a site.',
      'GPS typed to two decimal places (about 1 km off).',
      'A road line more than 2 km from the upazila the record names.',
      'A place read from text that is not really named in it — such as reading “Mirpur” as “Meherpur”.',
    ],
    accuracy: 'Places found by matching names were checked by hand: of 300 picked at random, 291 (97%) were right.',
  },
  limits: {
    title: 'Known limits, and where to be careful',
    intro: 'DeshMap shows only what was published, by the sources above. What was never published there is not here either. Beyond that:',
    items: [
      {
        title: 'Whether a work is finished is often not published',
        body: 'For about three in four contracts no official page says whether the work is finished. Past its planned end, DeshMap calls such a work “completion not published” — not “under way”, not “overdue”. “Overdue” is said only when an official status from the past year says the work is still going.',
      },
      {
        title: 'Amounts',
        body: 'Tenders carry no amount, so at the tender stage the plan’s estimated cost is shown, not a contract value. A work in two upazilas counts its whole value in each, so neighbouring places do not add up to the place above them.',
      },
      {
        title: 'Types of work and plain headlines are machine-made',
        body: 'The type of work is set by rules that read the title. On 100 works the rules had never seen, 83 were right — about one in six may be wrong. The plain headline (“Road work in Kapasia Upazila”) is built from the type and the place; the original title is shown right under it.',
      },
      {
        title: 'Joining records into one work',
        body: 'A work’s plan, tender and contract are joined by rules (package number, office, year). Where two routes can be compared they agree 99.97% of the time. Still, some contracts are not joined to their plan, and a package tendered again can show as two works.',
      },
      {
        title: 'Who a firm is',
        body: 'A firm without an e-GP account is known by its name, so two firms with one name can merge. The debarment list is matched by name too, so DeshMap says “a firm of this name is on the list” — which is not proof.',
      },
      {
        title: 'Outlines and names of places',
        body: 'Union outlines come from an older survey than upazila outlines and can spill over slightly when you zoom in; about 5% of unions have none. 67 unions have no Bangla name in any source and show in English.',
      },
      {
        title: 'Text as published',
        body: 'e-GP text is in English, as published; some descriptions carry broken characters from the source. National ID numbers are removed everywhere.',
      },
    ],
  },
  reuse: {
    title: 'Using this information',
    body: [
      'DeshMap is for looking things up: the works near you, one place or one work at a time. DeshMap’s own compilation — where each work is, which records belong together, the plain titles — is not offered for download or reuse. There is no file and no API.',
      'Every record was published by the Government or by a lender, and every work’s page links to the page it came from. To use a record, take it from that source and credit the source.',
      'Collecting information from this site by machine (scraping, bulk downloading) is not allowed. The site limits how fast and how far anyone can read it.',
    ],
  },
  more: {
    corrections: 'Spotted a mistake?',
    correctionsBody: 'If something looks wrong, or you want to reply to a note, tell us.',
    about: 'About DeshMap',
    aboutBody: 'What DeshMap is, and what it is not.',
  },
};

export const DATA_CONTENT: Record<Lang, DataContent> = { bn, en };
