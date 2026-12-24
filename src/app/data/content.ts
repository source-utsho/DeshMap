// The words of /data, in both languages. Long prose lives here, server-only, not in the message
// catalog (docs/ARCHITECTURE.md "i18n"): only the page itself needs it. In the text, `code` is
// set in mono and **this** in bold (./_components/Rich.tsx).
//
// Facts here come from docs/DATA.md and docs/SPEC.md §12; numbers that change nightly (works,
// shares by precision, the bulk file) are read live by the page, not written here.

import 'server-only';
import type { Lang } from '@/lib/i18n';

export interface Item {
  title: string;
  body: string;
}

export interface Source {
  name: string;
  what: string;
  terms: string;
  url: string;
}

export interface DataContent {
  meta: { description: string };
  lead: string;
  facts: { works: string; built: string; licence: string; licenceValue: string };
  nav: { label: string; download: string; api: string; ocds: string; locations: string; limits: string; licences: string };
  download: {
    title: string;
    body: string;
    size: string;
    releases: string;
    dataFrom: string;
    format: string;
    formatValue: string;
    checksum: string;
    button: (size: string) => string;
    note: string;
    notIncluded: string;
    missing: string;
    headers: string;
  };
  api: {
    title: string;
    intro: string;
    base: string;
    copy: string;
    copied: string;
    rulesTitle: string;
    rules: Item[];
    endpointsTitle: string;
    endpoints: { path: string; what: string }[];
    filtersTitle: string;
    filters: Item[];
    stagesLabel: string;
    typesLabel: string;
    examplesTitle: string;
    exampleList: string;
    exampleWork: string;
    exampleLoop: string;
    exampleResponse: string;
  };
  ocds: {
    title: string;
    intro: string;
    mappingTitle: string;
    mapping: { ours: string; theirs: string }[];
    ocid: string;
    releases: string;
    notIncluded: string;
    checked: string;
    endpoints: string;
  };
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
  licences: {
    title: string;
    ours: string;
    credit: string;
    creditLine: string;
    /** The OpenStreetMap notice its licence (ODbL) asks for, wherever its data is shown. */
    odbl: string;
    sourcesTitle: string;
    what: string;
    terms: string;
    sources: Source[];
  };
  more: { corrections: string; correctionsBody: string; about: string; aboutBody: string };
}

const SOURCES_URLS = {
  egp: 'https://www.eprocure.gov.bd',
  portal: 'https://bangladesh.gov.bd',
  adp: 'https://plandiv.gov.bd',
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
  ocds: 'https://standard.open-contracting.org/1.1/',
  fonts: 'https://openfontlicense.org',
};

const bn: DataContent = {
  meta: {
    description: 'দেশম্যাপের সব তথ্য বিনা মূল্যে: এক ফাইলে নামান, এপিআই দিয়ে নিন, OCDS মানে পান। তথ্য কোথা থেকে আসে, জায়গা কতটা নিশ্চিত, কী জানা নেই।',
  },
  lead: 'দেশম্যাপে যা দেখেন, তার সব তথ্য যে কেউ বিনা মূল্যে নামাতে আর নিজের কাজে ব্যবহার করতে পারেন। এই পাতায় আছে কীভাবে নেবেন, তথ্য কোথা থেকে আসে, আর কতটা ভরসা করা যায়।',
  facts: { works: 'মোট কাজ', built: 'তথ্য শেষ তৈরি', licence: 'লাইসেন্স', licenceValue: 'CC BY 4.0' },
  nav: {
    label: 'এই পাতায়',
    download: 'এক ফাইলে সব',
    api: 'এপিআই',
    ocds: 'OCDS',
    locations: 'জায়গা কীভাবে জানা যায়',
    limits: 'যা জানা নেই',
    licences: 'উৎস ও লাইসেন্স',
  },
  download: {
    title: 'সব কাজ এক ফাইলে',
    body: 'ই-জিপির প্রতিটি কাজ — পরিকল্পনা, টেন্ডার আর চুক্তি একসঙ্গে — আন্তর্জাতিক OCDS মানে, প্রতি লাইনে একটি কাজ। প্রতি রাতে নতুন করে তৈরি হয়।',
    size: 'আকার',
    releases: 'ই-জিপির কাজ',
    dataFrom: 'তথ্যের তারিখ',
    format: 'ধরন',
    formatValue: 'gzip করা JSON Lines, OCDS ১.১',
    checksum: 'মিলিয়ে দেখার কোড (SHA-256)',
    button: (size) => `ফাইলটি নামান · ${size}`,
    note: 'ফাইলটি বড়। মোবাইল ডেটার চেয়ে ওয়াই-ফাইতে নামানো ভালো। নামানো থেমে গেলে আবার সেখান থেকেই শুরু করা যায়।',
    notIncluded: 'স্থানীয় পরিষদের কাজ আর এডিপি প্রকল্প এই ফাইলে নেই — সেগুলো এপিআই থেকে পাওয়া যায়।',
    missing: 'আজ রাতের ফাইলটি এখনো তৈরি হচ্ছে। একটু পরে আবার দেখুন; ততক্ষণ এপিআই দিয়ে তথ্য নেওয়া যায়।',
    headers: 'প্রতিটি লাইন একটি OCDS রিলিজ। প্যাকেজের তথ্য (প্রকাশক, লাইসেন্স, তারিখ) পাওয়া যাবে `/api/v1` থেকে।',
  },
  api: {
    title: 'এপিআই: নিজের প্রোগ্রাম থেকে তথ্য নিন',
    intro: 'যেকোনো প্রোগ্রাম বা ওয়েবসাইট সরাসরি তথ্য চাইতে পারে। কোনো চাবি বা নিবন্ধন লাগে না। উত্তর আসে JSON-এ।',
    base: 'শুরুর ঠিকানা',
    copy: 'কপি করুন',
    copied: 'কপি হয়েছে',
    rulesTitle: 'যা জেনে রাখবেন',
    rules: [
      {
        title: 'সীমা',
        body: 'একটি ঠিকানা থেকে প্রতি ১০ মিনিটে ৬০০টি অনুরোধ। এর বেশি হলে উত্তর আসে `429`, সঙ্গে লেখা থাকে কত সেকেন্ড পরে আবার চাইবেন। সব তথ্য একসঙ্গে দরকার হলে ওপরের বড় ফাইলটি নামান।',
      },
      {
        title: 'পাতা ধরে আসে',
        body: 'তালিকা একবারে আসে না। প্রতিটি উত্তরে `next` থাকে — সেটি ধরে এগোন, যতক্ষণ না `null` হয়। ছাঁকনি দিলে কোনো পাতা ছোট, এমনকি খালিও হতে পারে; `next` থাকলে তবু এগিয়ে যান।',
      },
      { title: 'অন্য ওয়েবসাইট থেকে', body: 'CORS খোলা: যেকোনো ওয়েবপাতা ব্রাউজার থেকেই সরাসরি পড়তে পারে।' },
      { title: 'ভুল হলে', body: 'ভুল অনুরোধে `400`, না পেলে `404` — সঙ্গে কারণ লেখা থাকে (RFC 9457 problem JSON)। রাতের হালনাগাদের মুহূর্তে কখনো `503` আসতে পারে; এক মিনিট পরে আবার চাইবেন।' },
      { title: 'সংখ্যা আর তারিখ', body: 'টাকা সংখ্যায় (`amount`, মুদ্রা `BDT`), আইডি লেখা হিসেবে, তারিখ ISO 8601-এ। অঙ্ক প্রকাশিত না হলে `null` — কখনো শূন্য নয়।' },
    ],
    endpointsTitle: 'কী কী চাওয়া যায়',
    endpoints: [
      { path: '/api/v1/works', what: 'সারা দেশের কাজ, ধাপ অনুযায়ী। `place`, `firm` বা `office` দিয়ে সীমিত করুন।' },
      { path: '/api/v1/works/{recordId}', what: 'একটি কাজের সব প্রকাশিত তথ্য। কাজটির যেকোনো রেকর্ড নম্বর (`T-…`, `C-…`, `P-…`) দিলেই হয়।' },
      { path: '/api/v1/places', what: 'সব এলাকা, মূল হিসাবসহ। `tier` (যেমন `district`) আর `parent` দিয়ে বাছুন।' },
      { path: '/api/v1/places/{id}', what: 'একটি এলাকা: মোট হিসাব, ধাপ, ধরন ও বছর অনুযায়ী কাজ, ভেতরের এলাকাগুলো। `?outline=z9` দিলে সীমানাও (GeoJSON)।' },
      { path: '/api/v1/places/{id}/works', what: 'ওই এলাকার (আর তার ভেতরের এলাকাগুলোর) কাজ।' },
      { path: '/api/v1/firms/{id}', what: 'একটি প্রতিষ্ঠান: চুক্তির হিসাব, কোন অফিসের কাজ করে, কোন জেলায় কাজ করে।' },
      { path: '/api/v1/offices/{id}', what: 'একটি সরকারি অফিস: কী কেনে, কোন প্রতিষ্ঠানকে বেশি কাজ দেয়।' },
      { path: '/api/v1/search?q=', what: 'এলাকা, কাজ, প্রতিষ্ঠান ও অফিস খুঁজুন — বাংলা বা ইংরেজিতে। টেন্ডার নম্বর দিলে সরাসরি সেই কাজ।' },
      { path: '/api/v1/ocds/releases', what: 'সব কাজ OCDS আকারে, পাতা ধরে।' },
      { path: '/api/v1/ocds/releases/{ocid}', what: 'একটি কাজ OCDS আকারে (ocid বা যেকোনো রেকর্ড নম্বর দিয়ে)।' },
    ],
    filtersTitle: 'কাজের তালিকার ছাঁকনি',
    filters: [
      { title: '`stage`', body: 'কাজের ধাপ, কমা দিয়ে একাধিক:' },
      { title: '`type`', body: 'কাজের ধরন, কমা দিয়ে একাধিক:' },
      { title: '`fy`', body: 'অর্থবছর, যেমন `2025-26`, বা সীমা `2023-24..2025-26`।' },
      { title: '`min`, `max`', body: 'টাকার অঙ্ক (আনুমানিক খরচ বা চুক্তির মূল্য), টাকায়।' },
      { title: '`limit`', body: 'এক পাতায় কয়টি — সর্বোচ্চ ১০০।' },
    ],
    stagesLabel: 'ধাপ',
    typesLabel: 'ধরন',
    examplesTitle: 'উদাহরণ',
    exampleList: 'কাপাসিয়া উপজেলায় এখন খোলা টেন্ডার:',
    exampleWork: 'একটি কাজ, তার যেকোনো রেকর্ড নম্বর দিয়ে:',
    exampleLoop: 'জাভাস্ক্রিপ্টে পুরো তালিকা, পাতার পর পাতা:',
    exampleResponse: 'এখনকার আসল উত্তরটি দেখুন',
  },
  ocds: {
    title: 'OCDS: আন্তর্জাতিক মানে একই তথ্য',
    intro:
      'Open Contracting Data Standard (OCDS) হলো সরকারি কেনাকাটার তথ্য প্রকাশের আন্তর্জাতিক মান। অনেক দেশ এই মানে তথ্য দেয়, তাই একই সরঞ্জাম দিয়ে সব দেশের তথ্য পড়া যায়। দেশম্যাপ ই-জিপির প্রতিটি কাজকে OCDS ১.১-এর একটি রিলিজ হিসেবে প্রকাশ করে।',
    mappingTitle: 'কোন তথ্য কোথায় যায়',
    mapping: [
      { ours: 'বার্ষিক ক্রয় পরিকল্পনা', theirs: '`planning`; টেন্ডার হওয়ার আগে `tender` থাকে `planned` অবস্থায়, পরিকল্পিত তারিখসহ' },
      { ours: 'টেন্ডার বিজ্ঞপ্তি', theirs: '`tender`: প্রকাশ ও বন্ধের তারিখ, পদ্ধতি, আনুমানিক খরচ, ই-জিপির পাতার লিংক' },
      { ours: 'চুক্তি', theirs: 'প্রতিটি চুক্তির জন্য একটি `award` ও একটি `contract`; প্রতিষ্ঠান `parties`-এ, কেনার অফিস `buyer`' },
      { ours: 'কাজ শেষ হয়েছে কি না', theirs: 'চুক্তির `milestones`-এ “completion”: `met`, `notMet` বা `scheduled` — প্রকাশিত না হলে কোনো অবস্থা লেখা হয় না' },
      {
        ours: 'কাজের জায়গা',
        theirs: '`tender.items[].deliveryLocation` (Location এক্সটেনশন): সঠিক স্থান বিন্দু, রাস্তা রেখা; ইউনিয়ন, উপজেলা বা জেলা — `DESHMAP` গেজেটিয়ারে এলাকার আইডি; জায়গা জানা না থাকলে কিছুই না',
      },
      { ours: 'কাজের ধরন', theirs: 'আইটেমের `classification`, স্কিম `DESHMAP-WORK-TYPE`' },
    ],
    ocid: 'প্রতিটি কাজের একটি স্থায়ী ocid আছে: `ocds-deshmap-` আর কাজটির মূল রেকর্ড নম্বর, যেমন `ocds-deshmap-P-346833`। **এই উপসর্গটি এখনো Open Contracting Partnership-এর কাছে নিবন্ধিত নয়।** নিবন্ধনের পর এটি বদলাতে পারে।',
    releases:
      'দেশম্যাপ প্রতি রাতে উৎস থেকে সব তথ্য নতুন করে তৈরি করে, পুরোনো সংস্করণ রাখে না। তাই প্রতিটি কাজ একটি রিলিজে আসে, যাতে এখন জানা সবকিছু থাকে; কাজের তথ্য বদলালে রিলিজের আইডিও বদলায়।',
    notIncluded: 'স্থানীয় পরিষদের কাজ আর এডিপি প্রকল্প কেনাকাটার প্রক্রিয়া নয়, বাজেটের লাইন — তাই OCDS-এ নেই। সেগুলো JSON এপিআইতে আছে।',
    checked: 'ফাইল তৈরির সময় রিলিজগুলো OCDS ১.১.৫-এর আনুষ্ঠানিক স্কিমা (Location এক্সটেনশনসহ) দিয়ে যাচাই করা হয়। একটিও ভুল পেলে নতুন ফাইল প্রকাশ হয় না, আগেরটি থেকে যায়।',
    endpoints: 'রিলিজ প্যাকেজ: `/api/v1/ocds/releases` (পাতা ধরে) আর `/api/v1/ocds/releases/{ocid}` (একটি কাজ)।',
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
    intro: 'দেশম্যাপ শুধু প্রকাশিত তথ্য দেখায় — ই-জিপি, ইউনিয়ন ও উপজেলার ওয়েবসাইট আর এডিপি থেকে। যা সেখানে প্রকাশ হয়নি, তা এখানেও নেই। এ ছাড়া:',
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
        title: 'কখন হালনাগাদ হয়',
        body: 'নতুন টেন্ডার আসে প্রতি ঘণ্টায়; জায়গা, হিসাব আর বাকি সব প্রতি রাতে। তাই নতুন টেন্ডারের জায়গা পরদিন পর্যন্ত “স্থান জানা নেই” দেখাতে পারে। প্রতিটি কাজের পাতায় লেখা থাকে উৎসের পাতা শেষ কবে পড়া হয়েছে।',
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
  licences: {
    title: 'উৎস ও লাইসেন্স',
    ours: 'দেশম্যাপের তথ্য Creative Commons Attribution 4.0 (CC BY 4.0) লাইসেন্সে দেওয়া: ব্যবহার, ভাগ আর বদল করা যায়, শুধু উৎস হিসেবে দেশম্যাপ আর নিচের উৎসগুলোর নাম বলতে হবে। লাইসেন্সটি এখনো প্রাথমিক; বদলালে এখানেই জানানো হবে।',
    credit: 'উৎস হিসেবে লিখতে পারেন',
    creditLine: 'তথ্য: দেশম্যাপ — ই-জিপি, স্থানীয় সরকারের ওয়েবসাইট ও এডিপি থেকে; এলাকার সীমানা: BBS/OCHA (CC BY-IGO)',
    odbl: 'পটভূমির মানচিত্র, আর কাজের পাতায় দেখানো কিছু জায়গার অবস্থান, OpenStreetMap থেকে: © OpenStreetMap-এর অবদানকারীরা, Open Database License (ODbL) লাইসেন্সে। এই অবস্থানগুলো এক ফাইলের তথ্যে বা এপিআইতে নেই।',
    sourcesTitle: 'যেসব উৎস ব্যবহার করা হয়',
    what: 'কী নেওয়া হয়',
    terms: 'শর্ত',
    sources: [
      { name: 'বাংলাদেশ ই-জিপি (eprocure.gov.bd), বাংলাদেশ পাবলিক প্রকিউরমেন্ট অথরিটি', what: 'টেন্ডার, চুক্তি, বার্ষিক ক্রয় পরিকল্পনা, কাজের অবস্থা', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.egp },
      { name: 'ইউনিয়ন ও উপজেলার ওয়েবসাইট (জাতীয় তথ্য বাতায়ন)', what: 'স্থানীয় পরিষদের কাজ', terms: 'সরকারের প্রকাশ করা তথ্য; প্রতিটি কাজে মূল পাতার লিংক থাকে', url: SOURCES_URLS.portal },
      { name: 'বার্ষিক উন্নয়ন কর্মসূচি (পরিকল্পনা কমিশন)', what: 'উন্নয়ন প্রকল্প', terms: 'সরকারের প্রকাশ করা তথ্য', url: SOURCES_URLS.adp },
      { name: 'এলজিইডির সড়ক তথ্যভান্ডার', what: 'সড়কের রেখা', terms: 'এলজিইডির প্রকাশ করা তথ্য', url: SOURCES_URLS.lged },
      { name: 'প্রশাসনিক সীমানা COD-AB (বাংলাদেশ পরিসংখ্যান ব্যুরো, OCHA, HDX)', what: 'বিভাগ, জেলা, উপজেলা ও সিটি কর্পোরেশনের সীমানা ও কোড', terms: 'CC BY-IGO', url: SOURCES_URLS.codab },
      { name: 'geoBoundaries (উৎস: বাংলাদেশ পরিসংখ্যান ব্যুরো, OCHA ROAP)', what: 'ইউনিয়ন ও পৌরসভার সীমানা', terms: 'CC BY 3.0 IGO', url: SOURCES_URLS.geoboundaries },
      { name: 'জনসংখ্যা COD-PS, ২০২২ সালের শুমারি (BBS, UNFPA, US Census Bureau, HDX)', what: 'জনপ্রতি টাকার হিসাব', terms: 'CC BY-IGO', url: SOURCES_URLS.codps },
      { name: 'OpenStreetMap-এর অবদানকারীরা', what: 'পটভূমির মানচিত্রের তথ্য; কাজের শিরোনামে লেখা জায়গার নাম ও অবস্থান (অবস্থান দেখানো হয় শুধু কাজের পাতায়, ফাইলে বা এপিআইতে নয়)', terms: 'ODbL 1.0', url: SOURCES_URLS.osm },
      { name: 'বাংলাদেশ শিক্ষাতথ্য ও শিক্ষা পরিসংখ্যান ব্যুরো (BANBEIS)', what: 'শিক্ষাপ্রতিষ্ঠানের নামের তালিকা — শিরোনামে লেখা নামটি উপজেলায় একটিই কি না, তা দেখতে', terms: 'সরকারের প্রকাশ করা তথ্য', url: SOURCES_URLS.banbeis },
      { name: 'স্বাস্থ্য অধিদপ্তর (DGHS)', what: 'সরকারি স্বাস্থ্যকেন্দ্রের নাম ও অবস্থান — নামটি উপজেলায় একটিই কি না দেখতে; আরেকটি তালিকা একই জায়গা দেখালে তবেই পিন; অবস্থান দেখানো হয় শুধু কাজের পাতায়, ফাইলে বা এপিআইতে নয়', terms: 'সরকারের প্রকাশ করা তথ্য', url: SOURCES_URLS.dghs },
      { name: 'বাংলাদেশ জরিপ অধিদপ্তরের জাতীয় ভূ-তথ্য অবকাঠামো (এনএসডিআই)', what: 'স্কুল, মাদ্রাসা, স্বাস্থ্যকেন্দ্র, বাজার ও পরিষদের নাম ও অবস্থান — আরেকটি তালিকা একই জায়গা দেখালে তবেই পিন; অবস্থান দেখানো হয় শুধু কাজের পাতায়, ফাইলে বা এপিআইতে নয়', terms: 'সরকারের প্রকাশ করা তথ্য; পুনর্ব্যবহারের লাইসেন্স বলা নেই', url: SOURCES_URLS.nsdi },
      { name: 'এলজিইডির শিক্ষাপ্রতিষ্ঠানের জরিপ (HDX, OCHA ROAP)', what: 'স্কুলের নাম, শিরোনামের জায়গা চিনতে; অবস্থান দেখানো হয় না', terms: 'HDX-এ লাইসেন্স “অন্যান্য”', url: SOURCES_URLS.lgedEdu },
      { name: 'Protomaps', what: 'পটভূমির মানচিত্রের টাইল ও নকশা', terms: 'কোড BSD-3-Clause; টাইলের তথ্য OpenStreetMap (ODbL)', url: SOURCES_URLS.protomaps },
      { name: 'Open Contracting Data Standard (Open Contracting Partnership)', what: 'OCDS স্কিমা ও Location এক্সটেনশন', terms: 'Apache 2.0', url: SOURCES_URLS.ocds },
      { name: 'Noto Sans Bengali, Inter, IBM Plex Mono', what: 'অক্ষর', terms: 'SIL Open Font License 1.1', url: SOURCES_URLS.fonts },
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
    description: 'All of DeshMap’s data, free: one file to download, an API, the OCDS standard. Where the data comes from, how sure the places are, what is not known.',
  },
  lead: 'Everything DeshMap shows is free for anyone to download and reuse. This page says how to get it, where it comes from and how far to trust it.',
  facts: { works: 'Works', built: 'Data last built', licence: 'Licence', licenceValue: 'CC BY 4.0' },
  nav: {
    label: 'On this page',
    download: 'Everything in one file',
    api: 'API',
    ocds: 'OCDS',
    locations: 'How places are found',
    limits: 'Known limits',
    licences: 'Sources and licences',
  },
  download: {
    title: 'Every work in one file',
    body: 'Every e-GP work — its plan, tender and contract together — in the international OCDS format, one work per line. Made fresh every night.',
    size: 'Size',
    releases: 'e-GP works',
    dataFrom: 'Data from',
    format: 'Format',
    formatValue: 'gzipped JSON Lines, OCDS 1.1',
    checksum: 'Checksum (SHA-256)',
    button: (size) => `Download the file · ${size}`,
    note: 'The file is large: Wi-Fi is better than mobile data. A download that stops can carry on from where it stopped.',
    notIncluded: 'Local council works and ADP projects are not in this file; the API has them.',
    missing: 'Tonight’s file is still being made. Look again a little later; the API has the data meanwhile.',
    headers: 'Each line is one OCDS release. The package details (publisher, licence, date) are at `/api/v1`.',
  },
  api: {
    title: 'API: get the data from your own program',
    intro: 'Any program or website can ask for the data directly. No key, no sign-up. Answers are JSON.',
    base: 'Base address',
    copy: 'Copy',
    copied: 'Copied',
    rulesTitle: 'Good to know',
    rules: [
      { title: 'Limit', body: '600 requests per 10 minutes from one address. Past that the answer is `429`, saying how many seconds to wait. For everything at once, download the file above.' },
      {
        title: 'Pages',
        body: 'Lists come a page at a time. Every answer has `next`: follow it until it is `null`. With filters a page can be short, even empty — if `next` is there, keep going.',
      },
      { title: 'From other websites', body: 'CORS is open: any web page can read it straight from the browser.' },
      { title: 'Errors', body: 'A bad request gets `400`, a missing thing `404`, each with the reason (RFC 9457 problem JSON). During the nightly rebuild you may briefly get `503`: try again a minute later.' },
      { title: 'Numbers and dates', body: 'Taka as numbers (`amount`, currency `BDT`), ids as strings, dates in ISO 8601. An amount not published is `null`, never zero.' },
    ],
    endpointsTitle: 'What you can ask for',
    endpoints: [
      { path: '/api/v1/works', what: 'Works across the country, stage by stage. Narrow with `place`, `firm` or `office`.' },
      { path: '/api/v1/works/{recordId}', what: 'Everything published about one work. Any of its record ids (`T-…`, `C-…`, `P-…`) will do.' },
      { path: '/api/v1/places', what: 'All places, with their main numbers. Choose with `tier` (such as `district`) and `parent`.' },
      { path: '/api/v1/places/{id}', what: 'One place: totals, works by stage, type and year, the places inside it. `?outline=z9` adds its outline (GeoJSON).' },
      { path: '/api/v1/places/{id}/works', what: 'The works in that place (and the places inside it).' },
      { path: '/api/v1/firms/{id}', what: 'One firm: its contracts added up, the offices it works for, the districts it works in.' },
      { path: '/api/v1/offices/{id}', what: 'One government office: what it buys, the firms it uses most.' },
      { path: '/api/v1/search?q=', what: 'Find places, works, firms and offices, in Bangla or English. A tender number goes straight to its work.' },
      { path: '/api/v1/ocds/releases', what: 'Every work in OCDS, a page at a time.' },
      { path: '/api/v1/ocds/releases/{ocid}', what: 'One work in OCDS (by its ocid or any record id).' },
    ],
    filtersTitle: 'Filters for lists of works',
    filters: [
      { title: '`stage`', body: 'The stage, several separated by commas:' },
      { title: '`type`', body: 'The type of work, several separated by commas:' },
      { title: '`fy`', body: 'A fiscal year such as `2025-26`, or a range `2023-24..2025-26`.' },
      { title: '`min`, `max`', body: 'The amount (estimate or contract value), in taka.' },
      { title: '`limit`', body: 'How many per page, at most 100.' },
    ],
    stagesLabel: 'Stages',
    typesLabel: 'Types',
    examplesTitle: 'Examples',
    exampleList: 'Tenders open now in Kapasia Upazila:',
    exampleWork: 'One work, by any of its record ids:',
    exampleLoop: 'A whole list in JavaScript, page after page:',
    exampleResponse: 'See the real answer, as it is now',
  },
  ocds: {
    title: 'OCDS: the same data in the international standard',
    intro:
      'The Open Contracting Data Standard (OCDS) is the international way to publish public procurement data. Many countries publish in it, so the same tools read them all. DeshMap publishes each e-GP work as one OCDS 1.1 release.',
    mappingTitle: 'What goes where',
    mapping: [
      { ours: 'Annual procurement plan', theirs: '`planning`; before a tender, `tender` is `planned`, with the planned dates' },
      { ours: 'Tender notice', theirs: '`tender`: published and closing dates, method, estimated cost, the link to the e-GP page' },
      { ours: 'Contract', theirs: 'one `award` and one `contract` per contract; the firm in `parties`, the buying office as `buyer`' },
      { ours: 'Whether it is finished', theirs: 'the contract’s “completion” milestone: `met`, `notMet` or `scheduled` — no status at all when none is published' },
      {
        ours: 'Where the work is',
        theirs: '`tender.items[].deliveryLocation` (Location extension): an exact place as a point, a road as a line; a union, upazila or district as a place id in the `DESHMAP` gazetteer; nothing when the place is not known',
      },
      { ours: 'Type of work', theirs: 'the item’s `classification`, scheme `DESHMAP-WORK-TYPE`' },
    ],
    ocid: 'Every work has a lasting ocid: `ocds-deshmap-` and the work’s root record id, like `ocds-deshmap-P-346833`. **This prefix is not registered with the Open Contracting Partnership yet.** It may change once it is.',
    releases:
      'DeshMap rebuilds everything from the sources every night and keeps no history. So each work comes as one release holding everything known now; when the work’s data changes, so does the release id.',
    notIncluded: 'Local council works and ADP projects are budget lines, not procurement processes, so they are not in OCDS. The JSON API has them.',
    checked: 'While the file is made, releases are checked against the official OCDS 1.1.5 schema with the Location extension. If one fails, the new file is not published and the previous one stays.',
    endpoints: 'Release packages: `/api/v1/ocds/releases` (a page at a time) and `/api/v1/ocds/releases/{ocid}` (one work).',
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
    intro: 'DeshMap shows only what was published — on e-GP, on union and upazila websites, and in the ADP. What was never published there is not here either. Beyond that:',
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
        title: 'How fresh it is',
        body: 'New tenders arrive every hour; places, totals and everything else every night. So a new tender may show “Place not known” until the next day. Every work page says when its source pages were last read.',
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
  licences: {
    title: 'Sources and licences',
    ours: 'DeshMap’s data is offered under Creative Commons Attribution 4.0 (CC BY 4.0): use it, share it and change it, crediting DeshMap and the sources below. The licence is provisional; any change will be announced here.',
    credit: 'Suggested credit',
    creditLine: 'Data: DeshMap — from e-GP, local government websites and the ADP; place outlines: BBS/OCHA (CC BY-IGO)',
    odbl: 'The basemap, and the positions of some places shown on a work’s page, come from OpenStreetMap: © OpenStreetMap contributors, under the Open Database License (ODbL). These positions are not in the bulk file or the API.',
    sourcesTitle: 'The sources',
    what: 'What we use',
    terms: 'Terms',
    sources: [
      { name: 'Bangladesh e-GP (eprocure.gov.bd), Bangladesh Public Procurement Authority', what: 'Tenders, contracts, annual procurement plans, contract status', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.egp },
      { name: 'Union and upazila websites (National Portal)', what: 'Local council works', terms: 'Published by the Government; every work links to its source page', url: SOURCES_URLS.portal },
      { name: 'Annual Development Programme (Planning Commission)', what: 'Development projects', terms: 'Published by the Government', url: SOURCES_URLS.adp },
      { name: 'LGED road database', what: 'Road lines', terms: 'Published by LGED', url: SOURCES_URLS.lged },
      { name: 'Administrative boundaries COD-AB (Bangladesh Bureau of Statistics, OCHA, HDX)', what: 'Outlines and codes of divisions, districts, upazilas and city corporations', terms: 'CC BY-IGO', url: SOURCES_URLS.codab },
      { name: 'geoBoundaries (from the Bangladesh Bureau of Statistics, OCHA ROAP)', what: 'Union and pourashava outlines', terms: 'CC BY 3.0 IGO', url: SOURCES_URLS.geoboundaries },
      { name: 'Population COD-PS, 2022 census (BBS, UNFPA, US Census Bureau, HDX)', what: 'Taka per person', terms: 'CC BY-IGO', url: SOURCES_URLS.codps },
      { name: 'OpenStreetMap contributors', what: 'Basemap data; names and positions of places named in a work’s title (the position is shown only on the work’s page, never in the file or the API)', terms: 'ODbL 1.0', url: SOURCES_URLS.osm },
      { name: 'Bangladesh Bureau of Educational Information and Statistics (BANBEIS)', what: 'The list of institution names — to tell whether a name in a title is the only one in its upazila', terms: 'Published by the Government', url: SOURCES_URLS.banbeis },
      { name: 'Directorate General of Health Services (DGHS)', what: 'Names and positions of public health facilities — for the same check, and a pin only when another list puts the same place there; the position is shown only on the work’s page, never in the file or the API', terms: 'Published by the Government', url: SOURCES_URLS.dghs },
      { name: 'Survey of Bangladesh, National Spatial Data Infrastructure (NSDI)', what: 'Names and positions of schools, madrasas, health centres, markets and council offices — a pin only when another list puts the same place there; the position is shown only on the work’s page, never in the file or the API', terms: 'Published by the Government; no reuse licence stated', url: SOURCES_URLS.nsdi },
      { name: 'LGED education facilities survey (HDX, OCHA ROAP)', what: 'School names, to recognise places in a title; no positions are shown', terms: 'Licence “other” on HDX', url: SOURCES_URLS.lgedEdu },
      { name: 'Protomaps', what: 'Basemap tiles and style', terms: 'Code BSD-3-Clause; tile data OpenStreetMap (ODbL)', url: SOURCES_URLS.protomaps },
      { name: 'Open Contracting Data Standard (Open Contracting Partnership)', what: 'The OCDS schema and the Location extension', terms: 'Apache 2.0', url: SOURCES_URLS.ocds },
      { name: 'Noto Sans Bengali, Inter, IBM Plex Mono', what: 'Type', terms: 'SIL Open Font License 1.1', url: SOURCES_URLS.fonts },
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
