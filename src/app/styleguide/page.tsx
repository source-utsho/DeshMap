import { ChevronRight, Share2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button, buttonClass, IconButton } from '@/components/ui/Button';
import { FeedSection } from '@/components/feed/FeedSection';
import { FeedSkeleton } from '@/components/feed/FeedSkeleton';
import { FollowButton } from '@/components/follow/FollowButton';
import { PostButton } from '@/components/posts/PostButton';
import { ShareButton } from '@/components/share/ShareButton';
import { Card } from '@/components/ui/Card';
import { IndicatorList } from '@/components/work/IndicatorList';
import { WorkCard } from '@/components/work/WorkCard';
import { ComparisonBar } from '@/components/ui/ComparisonBar';
import { DateText } from '@/components/ui/DateText';
import { EmptyState } from '@/components/ui/EmptyState';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { IndicatorNote } from '@/components/ui/IndicatorNote';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { Mark } from '@/components/ui/Mark';
import { Money } from '@/components/ui/Money';
import { OfflineBannerView } from '@/components/ui/OfflineBanner';
import { PlaceBreadcrumb } from '@/components/ui/PlaceBreadcrumb';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { Skeleton, WorkCardSkeleton } from '@/components/ui/Skeleton';
import { StageChip } from '@/components/ui/StageChip';
import { StatBlock } from '@/components/ui/StatBlock';
import { ThemeSwitch } from '@/components/ui/ThemeSwitch';
import { Timeline } from '@/components/ui/Timeline';
import { currentAccount } from '@/lib/auth/session';
import { TOKENS, type TokenName } from '@/lib/design/tokens';
import { formatCount, formatDateTime, formatFiscalYear, formatPercent, formatTaka, formatTakaExact } from '@/lib/format';
import type { FeedSection as FeedSectionData, WorkCardData } from '@/lib/data/types';
import { INDICATOR_CODES, PRECISIONS, STAGE_KEYS, stageLabel, uiWord, WORK_TYPES, workTypeLabel, type Lang } from '@/lib/i18n';
import { getT, getThemeChoice } from '@/lib/i18n/server';
import { postsLive } from '@/lib/posts/live';
import { drawnFor } from '@/lib/posts/mark';
import { photoLimits } from '@/lib/posts/settings';
import { SearchDemo, SheetDemo, ToastDemo } from './Demos';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('common.styleguide.title'), robots: { index: false } };
}

// Everything on this page is a sample. The fixed "today" keeps the relative dates (and the
// screenshots taken of this page) the same from one day to the next.
const NOW = '2026-12-09T05:00:00Z';

/** Sample words for this page only: it is a reference for people building DeshMap, not a product page. */
const SAMPLE = {
  bn: {
    sections: {
      colour: 'রং',
      type: 'লেখার মাপ',
      buttons: 'বোতাম',
      stage: 'ধাপের চিহ্ন',
      precision: 'স্থানের নির্ভুলতা',
      workTypes: 'কাজের ধরন',
      money: 'টাকা',
      dates: 'তারিখ',
      numbers: 'সংখ্যা',
      breadcrumb: 'এলাকার পথ',
      stats: 'সংখ্যার ব্লক',
      compare: 'তুলনার বার',
      cards: 'কাজের কার্ড',
      feed: 'এলাকার কাজের তালিকা',
      skeleton: 'লোড হওয়ার সময়',
      slots: 'বোতাম ও খোঁজা (অন্য দলের জায়গা)',
      timeline: 'কাজের গল্প',
      indicator: 'লক্ষ করার মতো তথ্য',
      empty: 'ফাঁকা অবস্থা',
      toast: 'ছোট বার্তা',
      offline: 'ইন্টারনেট নেই',
      switches: 'ভাষা ও চেহারা',
      sheet: 'নিচের প্যানেল',
      mark: 'চিহ্ন',
    },
    typePage: 'পাতার শিরোনাম — কাপাসিয়া উপজেলা',
    typeTitle: 'অংশের শিরোনাম — এখন টেন্ডার খোলা',
    typeCard: 'কার্ডের শিরোনাম — ব্রাহ্মণবাড়িয়া সদরে রাস্তা পাকা করা',
    typeBody: 'মূল লেখা। সরকার আপনার এলাকায় কী কাজ করছে, কত টাকায়, কে করছে, কবে শেষ হওয়ার কথা — সব এক জায়গায়।',
    typeSmall: 'ছোট লেখা — প্রতিষ্ঠান, তারিখ, সূত্র।',
    typeCaption: 'সবচেয়ে ছোট লেখা (১৩ পিক্সেল) — এর চেয়ে ছোট বাংলা লেখা হয় না।',
    primary: 'আমার এলাকা দেখুন',
    soft: 'অনুসরণ করুন',
    outline: 'শেয়ার করুন',
    ghost: 'বাতিল',
    busy: 'পাঠানো হচ্ছে',
    disabled: 'এখন করা যাবে না',
    crumbs: ['ঢাকা বিভাগ', 'গাজীপুর', 'কাপাসিয়া', 'টোক ইউনিয়ন'],
    crumbLabel: 'এলাকা',
    statWorks: 'চলতি কাজ',
    statValue: 'এ বছরের মোট',
    statPerPerson: 'জনপ্রতি',
    statNotePerPerson: 'জাতীয় মাঝামাঝির চেয়ে বেশি',
    statNoteYear: 'অর্থবছর',
    compareLabel: 'জনপ্রতি খরচের তুলনা',
    compareMissing: 'তথ্য নেই',
    upazila: 'কাপাসিয়া উপজেলা',
    district: 'গাজীপুর জেলার মাঝামাঝি',
    national: 'সারা দেশের মাঝামাঝি',
    union: 'টোক ইউনিয়ন',
    cards: [
      { headline: 'টোক বাজার থেকে বীর উজলী পর্যন্ত রাস্তা পাকা করা', place: 'টোক ইউনিয়ন', dateLabel: 'বন্ধ হবে', party: 'এলজিইডি, কাপাসিয়া' },
      { headline: 'কাপাসিয়া সরকারি প্রাথমিক বিদ্যালয়ের নতুন চারতলা ভবন নির্মাণ', place: 'কাপাসিয়া উপজেলা', dateLabel: 'শেষ হওয়ার কথা', party: 'মেসার্স নমুনা ট্রেডার্স' },
      { headline: 'শীতলক্ষ্যা নদীর উপর সেতুর সংযোগ সড়ক মেরামত', place: 'গাজীপুর জেলা', dateLabel: 'শেষ হওয়ার কথা ছিল', party: 'মেসার্স নমুনা কনস্ট্রাকশন' },
      { headline: 'উপজেলা স্বাস্থ্য কমপ্লেক্সের জন্য ওষুধ কেনা', place: 'কাপাসিয়া উপজেলা', dateLabel: 'শেষ হয়েছে', party: 'উপজেলা স্বাস্থ্য কমপ্লেক্স' },
    ],
    plainCard: 'স্টেজ ছাড়া সাধারণ কার্ড — যেকোনো বিষয়বস্তুর জন্য।',
    steps: { plan: 'পরিকল্পনা', tender: 'টেন্ডার', award: 'কাজ দেওয়া', contract: 'চুক্তি', status: 'এখনকার অবস্থা' },
    stepPlan: 'আনুমানিক খরচ',
    stepTender: '৪টি দর জমা পড়েছে · উন্মুক্ত টেন্ডার',
    stepContract: 'কাজ শেষ হওয়ার কথা',
    stepStatus: 'কাজ চলছে',
    indicatorFacts: {
      single_bidder: 'এই টেন্ডারে ১টি দর জমা পড়েছে।',
      overdue: 'কাজটি ৩০ জুন ২০২৬-এ শেষ হওয়ার কথা ছিল; এখনো শেষ দেখানো হয়নি।',
      far_from_estimate: 'চুক্তির মূল্য ৳ ২.৯ কোটি, আনুমানিক খরচ ছিল ৳ ২.৩ কোটি — ২৬% বেশি।',
      dominant_firm: '২০২৫-২৬ অর্থবছরে এই অফিসের ৯টি চুক্তির মোট মূল্যের ৬১% একটি প্রতিষ্ঠান পেয়েছে।',
    },
    source: 'সরকারি পাতায় দেখুন',
    sheetTitle: 'কাপাসিয়া উপজেলা',
    sheetSummary: '৪২টি চলতি কাজ · ৳ ১৮.৪ কোটি',
    sheetHint: 'হাতল ধরে টানুন, অথবা হাতলে ফোকাস দিয়ে তীর চিহ্ন চাপুন।',
    idLabel: 'রেকর্ড নম্বর',
  },
  en: {
    sections: {
      colour: 'Colour',
      type: 'Type',
      buttons: 'Buttons',
      stage: 'Stage chip',
      precision: 'Precision badge',
      workTypes: 'Work types',
      money: 'Money',
      dates: 'Dates',
      numbers: 'Numbers',
      breadcrumb: 'Place breadcrumb',
      stats: 'Stat block',
      compare: 'Comparison bar',
      cards: 'Work card',
      feed: 'Feed section',
      skeleton: 'Skeleton',
      slots: 'Follow, share, search (slots)',
      timeline: 'Timeline',
      indicator: 'Indicator note',
      empty: 'Empty state',
      toast: 'Toast',
      offline: 'Offline banner',
      switches: 'Language and theme switches',
      sheet: 'Sheet',
      mark: 'Mark',
    },
    typePage: 'Page headline — Kapasia Upazila',
    typeTitle: 'Section headline — Tender open now',
    typeCard: 'Card headline — Paving a road in Brahmanbaria Sadar',
    typeBody: 'Body text. What the government is doing where you live, for how much, by whom and by when — in one place.',
    typeSmall: 'Small text — firm, date, source.',
    typeCaption: 'Caption (13 px) — Bangla is never set smaller than this.',
    primary: 'See my area',
    soft: 'Follow',
    outline: 'Share',
    ghost: 'Cancel',
    busy: 'Sending',
    disabled: 'Not available now',
    crumbs: ['Dhaka Division', 'Gazipur', 'Kapasia', 'Toke Union'],
    crumbLabel: 'Place',
    statWorks: 'Works under way',
    statValue: 'Total this year',
    statPerPerson: 'Per person',
    statNotePerPerson: 'above the national median',
    statNoteYear: 'fiscal year',
    compareLabel: 'Spending per person compared',
    compareMissing: 'No data',
    upazila: 'Kapasia Upazila',
    district: 'Typical for Gazipur District',
    national: 'Typical for the country',
    union: 'Toke Union',
    cards: [
      { headline: 'Paving the road from Toke Bazar to Bir Ujali', place: 'Toke Union', dateLabel: 'Closes', party: 'LGED, Kapasia' },
      { headline: 'New four-storey building for Kapasia Government Primary School', place: 'Kapasia Upazila', dateLabel: 'Due to finish', party: 'M/s Sample Traders' },
      { headline: 'Repair of the approach road to the bridge over the Shitalakshya', place: 'Gazipur District', dateLabel: 'Was due to finish', party: 'M/s Sample Construction' },
      { headline: 'Medicine for the Upazila Health Complex', place: 'Kapasia Upazila', dateLabel: 'Finished', party: 'Upazila Health Complex' },
    ],
    plainCard: 'A plain card without a stage — for any content.',
    steps: { plan: 'Plan', tender: 'Tender', award: 'Award', contract: 'Contract', status: 'Status now' },
    stepPlan: 'Estimated cost',
    stepTender: '4 bids received · open tender',
    stepContract: 'Due to finish',
    stepStatus: 'Work is under way',
    indicatorFacts: {
      single_bidder: 'This tender received 1 bid.',
      overdue: 'The work was due to finish on 30 June 2026 and is not yet shown as completed.',
      far_from_estimate: 'The contract is Tk 2.9 crore against an estimate of Tk 2.3 crore — 26% more.',
      dominant_firm: 'In fiscal year 2025-26 one firm holds 61% of the value of this office’s 9 contracts.',
    },
    source: 'See the official page',
    sheetTitle: 'Kapasia Upazila',
    sheetSummary: '42 works under way · Tk 18.4 crore',
    sheetHint: 'Drag the handle, or focus it and press the arrow keys.',
    idLabel: 'Record id',
  },
} as const;

const COLOUR_TOKENS: TokenName[] = ['bg', 'surface', 'surface-2', 'line', 'fg', 'muted', 'accent', 'accent-soft', 'river', 'map-paper'];
const STAGE_TOKENS: TokenName[] = ['st-planned', 'st-open', 'st-closed', 'st-underway', 'st-done', 'st-overdue', 'st-unpublished', 'st-cancelled'];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-4 border-t border-line pt-6">
      <h2 id={`${id}-h`} className="text-title font-bold text-fg">
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Swatch({ name }: { name: TokenName }) {
  return (
    <li className="flex items-center gap-3">
      <span className="size-11 flex-none rounded-xl border border-line" style={{ backgroundColor: `var(--${name})` }} />
      <span className="min-w-0">
        <span className="block font-mono text-caption text-fg">--{name}</span>
        <span className="block font-mono text-caption text-muted">
          {TOKENS.light[name]} · {TOKENS.dark[name]}
        </span>
      </span>
    </li>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line py-2 last:border-b-0">
      <span className="font-mono text-caption text-muted">{label}</span>
      <span className="text-body text-fg">{children}</span>
    </div>
  );
}

export default async function Styleguide() {
  const { lang, t } = await getT();
  const themeChoice = await getThemeChoice();
  const s = SAMPLE[lang];
  const sec = s.sections;
  const post = postsLive() ? { page: { kind: 'place' as const, id: 'U-166', name: lang === 'bn' ? 'কাপাসিয়া উপজেলা' : 'Kapasia Upazila' }, member: drawnFor(await currentAccount()), limits: photoLimits(), label: t('compose.post.button'), lead: t('compose.lead.post') } : null;

  // Sample work cards in the data layer's shape (src/lib/data/types.ts): what a real card is given.
  const place = (placeId: string, tier: 'union' | 'upazila' | 'district', nameBn: string, nameEn: string) => ({ placeId, tier, nameBn, nameEn, slug: placeId.toLowerCase() });
  const sampleCards = (l: Lang): WorkCardData[] => {
    const words = SAMPLE[l].cards;
    const base = { title: null, valueKind: 'contract' as const, firm: null, office: null };
    return [
      { ...base, workId: '1', recordId: 'T-1048576', headlineBn: SAMPLE.bn.cards[0].headline, headlineEn: SAMPLE.en.cards[0].headline, workType: 'road', stage: 'tender_open', valueTaka: '23000000', valueKind: 'estimate', keyDate: '2027-01-12T05:00:00Z', place: place('UN-3483', 'union', 'টোক', 'Toke'), precision: 2, office: { officeId: '11', name: words[0].party } },
      { ...base, workId: '2', recordId: 'C-907694', headlineBn: SAMPLE.bn.cards[1].headline, headlineEn: SAMPLE.en.cards[1].headline, workType: 'building_education', stage: 'under_way', valueTaka: '78450000', keyDate: '2027-06-30', place: place('U-166', 'upazila', 'কাপাসিয়া', 'Kapasia'), precision: 4, firm: { firmId: '12', name: words[1].party } },
      { ...base, workId: '3', recordId: 'C-907695', headlineBn: SAMPLE.bn.cards[2].headline, headlineEn: SAMPLE.en.cards[2].headline, workType: 'bridge_culvert', stage: 'overdue', valueTaka: '412000000', keyDate: '2026-06-30', place: place('D-20', 'district', 'গাজীপুর', 'Gazipur'), precision: 5, firm: { firmId: '13', name: words[2].party } },
      { ...base, workId: '4', recordId: 'P-2026', headlineBn: SAMPLE.bn.cards[3].headline, headlineEn: SAMPLE.en.cards[3].headline, workType: 'medical_supplies', stage: 'completion_unpublished', valueTaka: null, valueKind: null, keyDate: '2026-10-03', place: null, precision: 6, office: { officeId: '14', name: words[3].party } },
    ];
  };
  const sampleSection = (l: Lang): FeedSectionData => ({ key: 'under_way', place: null, items: sampleCards(l).slice(1, 3), nextCursor: null, total: 2, totalCapped: false });
  const sampleCoarser = (l: Lang): FeedSectionData => ({
    key: 'also_district',
    place: place('D-20', 'district', 'গাজীপুর', 'Gazipur'),
    items: sampleCards(l).slice(2, 3),
    nextCursor: null,
    total: null,
    totalCapped: false,
  });

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 pt-6 pb-24" data-testid="styleguide">
      <header className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Mark className="size-11" />
          <div className="min-w-0">
            <h1 className="text-page font-bold text-fg">{t('common.styleguide.title')}</h1>
            <p className="text-small text-muted">{t('common.app.name')}</p>
          </div>
        </div>
        <p className="text-body text-muted">{t('common.styleguide.intro')}</p>
        <div className="flex flex-wrap gap-3">
          <LanguageSwitch />
          <ThemeSwitch serverChoice={themeChoice} />
        </div>
      </header>

      <Section id="colour" title={sec.colour}>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {COLOUR_TOKENS.map((name) => (
            <Swatch key={name} name={name} />
          ))}
        </ul>
        <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {STAGE_TOKENS.map((name) => (
            <Swatch key={name} name={name} />
          ))}
        </ul>
        <div className="mt-5 flex items-center gap-3">
          <span className="dm-hatch h-11 w-28 flex-none rounded-xl border border-line" />
          <span className="font-mono text-caption text-muted">.dm-hatch — {s.compareMissing}</span>
        </div>
        <div className="mt-3 flex h-6 w-full max-w-sm overflow-hidden rounded-full border border-line" aria-hidden>
          {[0, 25, 50, 75, 100].map((p) => (
            <span key={p} className="flex-1" style={{ backgroundColor: `color-mix(in srgb, var(--accent) ${p}%, var(--surface-2))` }} />
          ))}
        </div>
      </Section>

      <Section id="type" title={sec.type}>
        <div className="flex flex-col gap-3">
          <p className="text-page font-bold text-fg">{s.typePage}</p>
          <p className="text-title font-bold text-fg">{s.typeTitle}</p>
          <p className="text-card font-semibold text-fg">{s.typeCard}</p>
          <p className="text-body text-fg">{s.typeBody}</p>
          <p className="text-small text-muted">{s.typeSmall}</p>
          <p className="text-caption text-muted">{s.typeCaption}</p>
          <p className="text-small text-muted">
            {s.idLabel}: <span className="font-mono font-medium text-fg">T-1048576 · C-907694 · P-2026-LGED-0421</span>
          </p>
        </div>
      </Section>

      <Section id="buttons" title={sec.buttons}>
        <div className="flex flex-wrap items-center gap-3">
          <Button>{s.primary}</Button>
          <Button variant="soft">{s.soft}</Button>
          <Button variant="outline" icon={<Share2 aria-hidden className="size-5" />}>
            {s.outline}
          </Button>
          <Button variant="ghost">{s.ghost}</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button busy>{s.busy}</Button>
          <Button disabled>{s.disabled}</Button>
          <Link href="/" className={buttonClass('soft', 'no-underline')}>
            {t('common.notFound.home')}
            <ChevronRight aria-hidden className="size-5" />
          </Link>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-card p-4" style={{ background: 'var(--map-paper)' }}>
          <IconButton label={t('map.action.nearMe')} floating tone="accent">
            <WORK_TYPE_ICONS.road aria-hidden className="size-5" />
          </IconButton>
          <IconButton label={t('map.action.layers')} floating>
            <WORK_TYPE_ICONS.other aria-hidden className="size-5" />
          </IconButton>
          <IconButton label={t('map.action.nearMe')} floating tone="accent" busy>
            <WORK_TYPE_ICONS.road aria-hidden className="size-5" />
          </IconButton>
          <IconButton label={t('common.action.share')}>
            <Share2 aria-hidden className="size-5" />
          </IconButton>
        </div>
      </Section>

      <Section id="stage" title={sec.stage}>
        <ul className="flex flex-wrap gap-2">
          {STAGE_KEYS.map((stage) => (
            <li key={stage}>
              <StageChip stage={stage} lang={lang} />
            </li>
          ))}
        </ul>
        <ul className="mt-3 flex flex-wrap gap-2">
          {STAGE_KEYS.map((stage) => (
            <li key={stage}>
              <StageChip stage={stage} lang={lang} size="sm" />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="precision" title={sec.precision}>
        <ul className="flex flex-wrap gap-2">
          {PRECISIONS.map((precision) => (
            <li key={precision}>
              <PrecisionBadge precision={precision} lang={lang} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="work-types" title={sec.workTypes}>
        <ul className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
          {WORK_TYPES.map((type) => {
            const Icon = WORK_TYPE_ICONS[type];
            return (
              <li key={type} className="flex items-center gap-2.5 text-body text-fg">
                <span className="flex size-9 flex-none items-center justify-center rounded-full bg-surface-2 text-muted">
                  <Icon aria-hidden className="size-[1.125rem]" />
                </span>
                {workTypeLabel(type, lang)}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section id="money" title={sec.money}>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <Money taka={23_000_000} lang={lang} size="page" kind="contract" />
          <Money taka={23_000_000} lang={lang} kind="estimate" />
          <Money taka={456_700} lang={lang} kind="allocation" />
          <Money taka={null} lang={lang} kind="estimate" />
        </div>
        <div className="mt-4">
          {[0, 999, 12_500, 100_000, 9_995_000, 1_234_500_000, 7_900_000_000_000, -6_000_000].map((n) => (
            <Row key={n} label={String(n)}>
              <Money taka={n} lang={lang} size="inline" />
              <span className="ml-3 text-small text-muted">{formatTakaExact(n, lang)}</span>
            </Row>
          ))}
        </div>
      </Section>

      <Section id="dates" title={sec.dates}>
        {[
          ['2027-01-12', 'future'],
          ['2026-12-10', 'tomorrow'],
          ['2026-12-09', 'today'],
          ['2026-12-08', 'yesterday'],
          ['2026-11-05', 'past'],
          ['2026-03-01', 'months'],
          ['2029-06-30', 'years'],
        ].map(([date, label]) => (
          <Row key={date} label={`${date} (${label})`}>
            <DateText date={date} lang={lang} now={NOW} />
          </Row>
        ))}
        <Row label="short">
          <DateText date="2027-01-12" lang={lang} now={NOW} short />
        </Row>
        <Row label="relative={false}">
          <DateText date="2027-01-12" lang={lang} now={NOW} relative={false} />
        </Row>
        <Row label="null">
          <DateText date={null} lang={lang} now={NOW} />
        </Row>
        <Row label="formatDateTime">{formatDateTime('2026-12-09T04:30:00Z', lang)}</Row>
      </Section>

      <Section id="numbers" title={sec.numbers}>
        <Row label="formatCount(205953)">{formatCount(205_953, lang)}</Row>
        <Row label="formatCount(…, {compact})">{formatCount(205_953, lang, { compact: true })}</Row>
        <Row label="count.works">{t('common.count.works', { n: 42 })}</Row>
        <Row label="formatPercent(0.234)">{formatPercent(0.234, lang)}</Row>
        <Row label="formatPercent(0.26, {signed})">{formatPercent(0.26, lang, { signed: true })}</Row>
        <Row label="formatPercent(0.004)">{formatPercent(0.004, lang)}</Row>
        <Row label="formatFiscalYear('2026-27')">{formatFiscalYear('2026-27', lang)}</Row>
      </Section>

      <Section id="breadcrumb" title={sec.breadcrumb}>
        <PlaceBreadcrumb
          label={s.crumbLabel}
          places={s.crumbs.map((name, i) => ({ name, href: i < s.crumbs.length - 1 ? '/styleguide#breadcrumb' : undefined }))}
        />
      </Section>

      <Section id="stats" title={sec.stats}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
          <StatBlock label={s.statWorks} value={formatCount(42, lang)} note={<StageChip stage="under_way" lang={lang} size="sm" />} />
          <StatBlock label={s.statValue} value={<Money taka={184_000_000} lang={lang} />} note={`${formatFiscalYear('2026-27', lang)} ${s.statNoteYear}`} />
          <StatBlock label={s.statPerPerson} value={formatTaka(5_340, lang)} note={`${formatPercent(0.18, lang, { signed: true })} ${s.statNotePerPerson}`} />
        </div>
      </Section>

      <Section id="compare" title={sec.compare}>
        <ComparisonBar
          label={s.compareLabel}
          missingText={s.compareMissing}
          className="max-w-md"
          rows={[
            { label: s.upazila, value: 5340, display: formatTaka(5340, lang), highlight: true },
            { label: s.district, value: 4100, display: formatTaka(4100, lang) },
            { label: s.national, value: 4520, display: formatTaka(4520, lang) },
            { label: s.union, value: null, display: '' },
          ]}
        />
      </Section>

      <Section id="cards" title={sec.cards}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {sampleCards(lang).map((work) => (
            <WorkCard key={work.workId} work={work} lang={lang} now={NOW} />
          ))}
          <Card>
            <p className="text-body text-fg">{s.plainCard}</p>
          </Card>
        </div>
      </Section>

      <Section id="feed" title={sec.feed}>
        <div className="flex max-w-md flex-col gap-8">
          <FeedSection placeId="U-166" section={{ key: 'tender_open', place: null, items: [], nextCursor: null, total: 0, totalCapped: false }} fiscalYear="2026-27" />
          <FeedSection placeId="U-166" section={sampleSection(lang)} fiscalYear="2026-27" />
          <FeedSection placeId="U-166" section={sampleCoarser(lang)} fiscalYear="2026-27" />
        </div>
      </Section>

      <Section id="skeleton" title={sec.skeleton}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <WorkCardSkeleton />
          <FeedSkeleton />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-11 w-40 rounded-full" />
          </div>
        </div>
      </Section>

      <Section id="timeline" title={sec.timeline}>
        <Timeline
          className="max-w-md"
          missingText={uiWord('notPublished', lang)}
          steps={[
            {
              key: 'plan',
              title: s.steps.plan,
              stage: 'planned',
              meta: formatFiscalYear('2026-27', lang),
              children: (
                <>
                  {s.stepPlan}: <Money taka={23_000_000} lang={lang} size="inline" />
                </>
              ),
            },
            { key: 'tender', title: s.steps.tender, stage: 'tender_open', meta: <DateText date="2026-08-14" lang={lang} now={NOW} relative={false} short />, children: s.stepTender },
            { key: 'award', title: s.steps.award, stage: 'tender_closed', missing: true },
            {
              key: 'contract',
              title: s.steps.contract,
              stage: 'under_way',
              meta: <DateText date="2026-10-02" lang={lang} now={NOW} relative={false} short />,
              children: (
                <>
                  {s.stepContract}: <DateText date="2027-06-30" lang={lang} now={NOW} />
                </>
              ),
            },
            { key: 'status', title: s.steps.status, stage: 'under_way', children: s.stepStatus },
          ]}
        />
      </Section>

      <Section id="indicator" title={sec.indicator}>
        <div className="flex flex-col gap-3">
          {INDICATOR_CODES.map((code) => (
            <IndicatorNote
              key={code}
              code={code}
              lang={lang}
              source={
                <a href="#indicator" className="font-medium">
                  {s.source}
                </a>
              }
            >
              {s.indicatorFacts[code]}
            </IndicatorNote>
          ))}
        </div>
      </Section>

      <Section id="slots" title={sec.slots}>
        <div className="flex flex-wrap items-center gap-3">
          <FollowButton kind="place" id="U-166" />
          <ShareButton kind="place" id="U-166" title={s.sheetTitle} />
          <SearchDemo />
        </div>
        <IndicatorList
          className="mt-6"
          indicators={[
            { code: 'single_bidder', recordId: 'C-907694', detail: { bids_received: 1 } },
            { code: 'far_from_estimate', recordId: 'C-907694', detail: { contract_taka: 29_000_000, estimate_taka: 23_000_000, difference_share: 0.26 } },
          ]}
        />
      </Section>

      {/* Two, as a page can hold them: whichever is tapped, one sheet opens (e2e/net3-join-action.spec.ts). */}
      {post && (
        <Section id="post" title={post.label}>
          <div className="flex flex-wrap items-center gap-3">
            <PostButton {...post} />
            <PostButton {...post} variant="soft" />
          </div>
        </Section>
      )}

      <Section id="empty" title={sec.empty}>
        <EmptyState
          title={t('feed.empty.noOpenTenders')}
          action={
            <Link href="/styleguide#empty" className={buttonClass('soft', 'no-underline')}>
              {t('feed.empty.seeParent', { place: lang === 'bn' ? 'কাপাসিয়া উপজেলার' : 'Kapasia Upazila' })}
              <ChevronRight aria-hidden className="size-5" />
            </Link>
          }
        />
      </Section>

      <Section id="toast" title={sec.toast}>
        <ToastDemo />
      </Section>

      <Section id="offline" title={sec.offline}>
        <div className="flex flex-col gap-2">
          <OfflineBannerView className="rounded-xl" />
          <OfflineBannerView saved={false} className="rounded-xl" />
        </div>
      </Section>

      <Section id="sheet" title={sec.sheet}>
        <p className="mb-3 text-small text-muted">{s.sheetHint}</p>
        <SheetDemo
          header={
            <div className="px-4 pb-3">
              <h3 className="text-card font-semibold text-fg">{s.sheetTitle}</h3>
              <p className="truncate text-small text-muted">{s.sheetSummary}</p>
            </div>
          }
        >
          <div className="flex flex-col gap-3 px-4 pb-6">
            <h4 className="flex items-center gap-2 text-body font-semibold text-fg">
              {stageLabel('tender_open', lang)}
              <span className="text-small font-normal text-muted">{formatCount(2, lang)}</span>
            </h4>
            {sampleCards(lang)
              .slice(0, 3)
              .map((work) => (
                <WorkCard key={work.workId} work={work} lang={lang} now={NOW} />
              ))}
          </div>
        </SheetDemo>
      </Section>

      <Section id="mark" title={sec.mark}>
        <div className="flex flex-wrap items-end gap-5">
          <Mark className="size-4" />
          <Mark className="size-6" />
          <Mark className="size-8" />
          <Mark className="size-12" />
          <Mark className="size-20" />
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed-size local icon, shown as shipped */}
          <img src="/icons/maskable-512.png" alt="" width={80} height={80} className="size-20 rounded-full" />
        </div>
      </Section>
    </main>
  );
}
