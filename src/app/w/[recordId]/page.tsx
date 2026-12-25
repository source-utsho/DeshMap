// The work page (docs/SPEC.md §3): the whole story of one piece of government work — what, where
// (and how sure), how much, who, by when — from its plan to its finish, everything the records
// published, the indicators that apply, and the official pages to check it against.
//
// Any member record id resolves to the work; the page then redirects to the work's own address
// (`anchor_record_id`), carrying `?from=<member>` so the record the visitor came by is marked.
// No loading.tsx above this page: notFound() must answer 404 (docs/ARCHITECTURE.md "Request flow").

import { Building, HardHat } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AiExplanation } from '@/components/ai/AiExplanation';
import { CitizenMedia } from '@/components/contrib/CitizenMedia';
import { ContributeEntry } from '@/components/contrib/ContributeEntry';
import { FollowButton } from '@/components/follow/FollowButton';
import { ReadAloud } from '@/components/offline/ReadAloud';
import { PageHeader } from '@/components/page/PageHeader';
import { shareMetadata } from '@/components/share/metadata';
import { ShareButton } from '@/components/share/ShareButton';
import { PageFrame } from '@/components/shell/PageFrame';
import { buttonClass } from '@/components/ui/Button';
import { DateText } from '@/components/ui/DateText';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { Money } from '@/components/ui/Money';
import { PlaceBreadcrumb } from '@/components/ui/PlaceBreadcrumb';
import { StageChip } from '@/components/ui/StageChip';
import { printedAmount, publishedFields } from '@/components/work/fields';
import { correctionPath, IndicatorList } from '@/components/work/IndicatorList';
import { officeNameFor } from '@/lib/ai/organizations';
import { AboutHere } from '@/components/work/AboutHere';
import { HowWeKnow } from '@/components/work/HowWeKnow';
import { Letter } from '@/components/work/Letter';
import { MiniMap } from '@/components/work/MiniMap';
import { miniMapDrawing } from '@/components/work/minimap-data';
import { PlaceHint } from '@/components/work/PlaceHint';
import { PublishedFields } from '@/components/work/PublishedFields';
import { RecordList } from '@/components/work/RecordList';
import { markAt, printedDistrict, projectPlaceSource, ringAt, unplacedReason, writtenLocation } from '@/components/work/minimap';
import { buildStory, estimateComparable } from '@/components/work/story';
import { StoryTimeline } from '@/components/work/StoryTimeline';
import { workHeadline } from '@/components/work/WorkCard';
import { getWork, type WorkFull } from '@/lib/data';
import { getAboutForWork } from '@/lib/data/about';
import { getPlaceHintRows } from '@/lib/data/place-hints';
import { contributePath } from '@/lib/contrib/paths';
import { DISC_M } from '@/lib/loc/about';
import { chosenPlace, placeCredit, placeHints } from '@/lib/loc/hint';
import { aboutName } from '@/lib/loc/how';
import { daysUntil, formatNumber, formatPercent, formatTaka } from '@/lib/format';
import { valueKindLabel, placeCrumbName, placeName, stageDateLabel, stageLabel, workTypeLabel, type Lang, type RecordKind, type Translator } from '@/lib/i18n';
import { estimateDifference, toNumber } from '@/lib/indicators';
import { getT } from '@/lib/i18n/server';
import { firmPath, officePath, placePath, workPath } from '@/lib/ids';
import { parseRecordId } from '@/lib/ids/record';
import { workSpeechText } from '@/lib/offline/speech';
import { netPagesFeed } from '@/lib/switches';

type Props = {
  params: Promise<{ recordId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** The credit line under a marked place, by whose position it is (placeCredit). */
const CREDIT_KEY = { osm: 'loc.hint.osm', nsdi: 'loc.hint.nsdi', dghs_loc: 'loc.hint.dghs_loc' } as const;

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** "কাপাসিয়া উপজেলা · ৳ ৬২.৮ লাখ · কাজ শেষ": the line under a shared link and in search results. */
function summaryLine(work: WorkFull, lang: Lang, t: Translator): string {
  const place = work.card.place ? placeName(work.card.place, lang) : t('work.meta.unplaced');
  return [place, formatTaka(work.card.valueTaka, lang), stageLabel(work.card.stage, lang)].join(' · ');
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { recordId } = await params;
  const { lang, t } = await getT();
  const work = await getWork(recordId);
  // The not-found page's title, not the home's (review round 1).
  if (!work) return { title: t('common.notFound.title'), robots: { index: false } };
  // Every member record id shows this page; the anchor's address is the one to index and share.
  return shareMetadata({
    kind: 'work',
    id: work.recordId,
    title: workHeadline(work.card, lang),
    description: summaryLine(work, lang, t),
    path: workPath(work.recordId),
    lang,
    siteName: t('common.app.name'),
  });
}

export default async function WorkPage({ params, searchParams }: Props) {
  const [{ recordId }, query] = await Promise.all([params, searchParams]);
  const work = await getWork(recordId);
  if (!work) notFound();

  // One address per work: a member's id (or the anchor typed differently) goes to the anchor's.
  if (safeDecode(recordId) !== work.recordId) {
    const next = new URLSearchParams();
    if (work.requestedRecordId !== work.recordId) next.set('from', work.requestedRecordId);
    const lang = one(query.lang);
    if (lang) next.set('lang', lang);
    const q = next.toString();
    redirect(`${workPath(work.recordId)}${q ? `?${q}` : ''}`);
  }

  const { lang, t } = await getT();
  const { card } = work;
  const headline = workHeadline(card, lang);
  const original = work.titleEn ?? work.titleBn;
  const from = parseRecordId(one(query.from))?.id ?? null;
  const requested = from && from !== work.recordId && work.records.some((r) => r.recordId === from) ? from : null;
  const sourceUrls = Object.fromEntries(work.records.map((r) => [r.recordId, r.sourceUrl]));
  const kinds: Record<string, RecordKind> = Object.fromEntries(work.records.map((r) => [r.recordId, r.kind]));
  const TypeIcon = WORK_TYPE_ICONS[card.workType];

  // Its "about here" markers (docs/specs/about-here): none while the switch is off or their gate is
  // closed, nor for a work with a pin or line of its own.
  const about = work.bestPrecision <= 2 ? [] : await getAboutForWork(work.workId);
  // The place the title names (card PH): only for a work with no pin or line of its own, and not
  // beside a marker, so one possibility is said once.
  const [drawing, hintRows] = await Promise.all([miniMapDrawing(work, undefined, about.map((a) => a.point)), work.bestPrecision <= 2 || about.length > 0 ? Promise.resolve([]) : getPlaceHintRows(work.recordId)]);
  const hints = placeHints(hintRows, lang);
  const drawable = new Set(hints.flatMap((h) => h.places).filter((p) => markAt(drawing?.fit, p.point)).map((p) => p.featureId));
  const chosen = chosenPlace(hints, one(query.place));
  const chosenAt = chosen && drawable.has(chosen.featureId) ? markAt(drawing?.fit, chosen.point) : null;
  const mark = chosen && chosenAt ? { ...chosenAt, name: chosen.name, label: t('loc.hint.mark', { name: chosen.name }) } : null;
  const credit = placeCredit(chosen);
  const hintHref = (featureId: string | null) => {
    const next = new URLSearchParams();
    for (const key of ['from', 'lang']) {
      const v = one(query[key]);
      if (v) next.set(key, v);
    }
    if (featureId) next.set('place', featureId);
    const q = next.toString();
    return `${workPath(work.recordId)}${q ? `?${q}` : ''}#where-h`;
  };
  const story = buildStory(work);
  const groups = publishedFields(work);

  // The value at the top: the contract when there is one (with how far it is from the estimate), else the estimate or allocation.
  const contractTaka = toNumber(work.contractTaka);
  // an award printed only in US dollars or another currency (World Bank, AIIB, IsDB, BPPA): its
  // amount as printed; else an award notice whose amount is only in its letter (BPPA notices:
  // independent check of R1, the page said "Amount not published")
  const printed = work.records.map((r) => printedAmount(r)).find((v) => v !== null) ?? null;
  const inLetter = work.records.some((r) => r.kind === 'bppa_noa' && toNumber(r.detail.letter_value_as_read) !== null);
  const estimateTaka = toNumber(work.estimateTaka);
  // Not across two tenders' contracts, a rate or hire contract (review round 1): the same rule as far_from_estimate.
  const difference = contractTaka !== null && estimateComparable(work) ? estimateDifference(estimateTaka, contractTaka) : null;
  // One due date on the page: a work under way or overdue shows the one its status step gives
  // (the later of the planned finish and a current status's end).
  const status = story.find((s) => s.key === 'status');
  const keyDateShown = status?.key === 'status' && (status.outcome === 'overdue' || status.outcome === 'ongoing') && status.date ? status.date : card.keyDate;
  const keyDays = keyDateShown ? daysUntil(keyDateShown) : null;
  const citizenPin = work.places.some((p) => p.precision === 1 && p.source === 'citizen');
  const net = netPagesFeed();
  const originalTitle = original && original !== headline && (
    <p className="mt-1.5 text-small text-muted">
      <span className="sr-only">{t('work.title.original')}: </span>
      <span lang={work.titleEn ? 'en' : 'bn'} className="break-words">
        {original}
      </span>
    </p>
  );

  return (
    <PageFrame>
      <article data-testid="work-page" data-work-id={work.workId} data-record-id={work.recordId} data-stage={card.stage}>
        {work.trail.length > 0 && (
          <PlaceBreadcrumb label={t('common.place.trail')} places={work.trail.map((p) => ({ name: placeCrumbName(p, lang), href: placePath(p) }))} />
        )}

        {net ? (
          <div className="mt-3">
            <PageHeader
              kind="work"
              id={work.recordId}
              name={headline}
              nameNote={originalTitle}
              facts={
                <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <StageChip stage={card.stage} lang={lang} planStale={card.planStale} />
                  <span className="inline-flex items-center gap-1.5">
                    <TypeIcon aria-hidden className="size-4 flex-none" />
                    {workTypeLabel(card.workType, lang)}
                  </span>
                </span>
              }
            />
          </div>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <StageChip stage={card.stage} lang={lang} planStale={card.planStale} />
              <span className="inline-flex items-center gap-1.5 text-small text-muted">
                <TypeIcon aria-hidden className="size-4 flex-none" />
                {workTypeLabel(card.workType, lang)}
              </span>
            </div>
            <h1 className="mt-2 text-page font-bold text-fg">{headline}</h1>
            {originalTitle}
          </>
        )}

        <div className="mt-5 rounded-card border border-line bg-surface p-4">
          {contractTaka !== null ? (
            <Money taka={contractTaka} kind="contract" lang={lang} size="page" />
          ) : card.valueTaka === null && printed !== null ? (
            // round 2, R1: a contract in US dollars or another currency, as printed (never converted)
            <span className="inline-flex flex-col" data-testid="value-usd">
              <span className="text-caption text-muted">{valueKindLabel('contract', lang)}</span>
              <span className="num text-[1.875rem] leading-[2.5rem] font-bold text-fg">
                {printed.currency === 'USD'
                  ? t('work.money.usd', { amount: formatNumber(printed.amount, lang, { maxDecimals: 2 }) })
                  : t('work.money.foreign', { amount: formatNumber(printed.amount, lang, { maxDecimals: 2 }), currency: printed.currency })}
              </span>
            </span>
          ) : card.valueTaka === null && inLetter ? (
            <span className="inline-flex flex-col" data-testid="value-in-letter">
              <span className="text-caption text-muted">{valueKindLabel('contract', lang)}</span>
              <span className="text-body font-semibold text-fg">{t('work.money.inLetter')}</span>
            </span>
          ) : (
            <Money taka={card.valueTaka} kind={card.valueKind ?? undefined} lang={lang} size="page" />
          )}
          {contractTaka !== null && work.counts.contracts > 1 && <p className="text-caption text-muted">{t('work.value.contracts', { n: work.counts.contracts })}</p>}
          {difference !== null && estimateTaka !== null && (
            <p className="mt-1 text-small text-muted" data-testid="estimate-compare">
              {Math.abs(difference) < 0.005
                ? t('work.value.estimate.same', { estimate: formatTaka(estimateTaka, lang) })
                : t(difference < 0 ? 'work.value.estimate.less' : 'work.value.estimate.more', { estimate: formatTaka(estimateTaka, lang), share: formatPercent(Math.abs(difference), lang) })}
            </p>
          )}
          {keyDateShown && (
            <p className="mt-3 text-small text-muted" data-testid="key-date">
              {stageDateLabel(card.stage, lang, (keyDays ?? 0) < 0, { recordId: work.recordId })} <DateText date={keyDateShown} lang={lang} className="font-medium text-fg" />
            </p>
          )}
          {(work.firm || work.office) && (
            // The two main ways on from a work: each 44 px to the finger (DESIGN "Layout"; review
            // round 6 measured 22 px, 4 px apart).
            <div className="mt-2 flex flex-col border-t border-line pt-1 text-small">
              {work.firm && (
                <p className="flex min-w-0 items-center gap-1.5">
                  <HardHat aria-hidden className="size-4 flex-none text-muted" />
                  <span className="sr-only">{t('work.party.firm')}: </span>
                  <Link href={firmPath(work.firm.firmId)} className="inline-flex min-h-11 min-w-0 items-center font-medium break-words" data-testid="work-firm-link">
                    {work.firm.name}
                  </Link>
                </p>
              )}
              {work.office && (
                <p className="flex min-w-0 items-center gap-1.5">
                  <Building aria-hidden className="size-4 flex-none text-muted" />
                  <span className="sr-only">{t('work.party.office')}: </span>
                  <Link href={officePath(work.office.officeId)} className="inline-flex min-h-11 min-w-0 items-center break-words" data-testid="work-office-link">
                    {officeNameFor(work.office.name, lang)}
                  </Link>
                </p>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label={t('work.actions.label')}>
          {!net && <FollowButton kind="work" id={work.recordId} />}
          {!net && <ShareButton kind="work" id={work.recordId} title={headline} />}
          <ReadAloud text={workSpeechText(card, lang, headline)} />
        </div>

        <section aria-labelledby="where-h" className="mt-8">
          <h2 id="where-h" className="text-title font-semibold text-fg">
            {t('work.places.heading')}
          </h2>
          <MiniMap
            drawing={drawing}
            stage={card.stage}
            workType={card.workType}
            officeDistrict={work.officeDistrict}
            citizenPin={citizenPin}
            writtenPlace={drawing ? null : writtenLocation(work.records)}
            unplacedReason={drawing ? null : unplacedReason(work.places)}
            printedDistrict={drawing ? null : printedDistrict(work.records)}
            placeSource={projectPlaceSource(work.places)}
            purchase={work.siteKind === 'purchase'}
            mark={mark}
            markCredit={mark && credit ? t(CREDIT_KEY[credit]) : null}
            about={about.map((a) => ({ name: aboutName(a, lang, t), at: ringAt(drawing?.fit, a.point, DISC_M) }))}
            lang={lang}
            t={t}
            className="mt-3"
          />
          <AboutHere marks={about} recordId={work.recordId} sourceUrl={sourceUrls[work.recordId] ?? null} lang={lang} t={t} className="mt-3" />
          <PlaceHint
            hints={hints}
            hrefFor={hintHref}
            chosen={mark ? chosen!.featureId : null}
            drawable={drawable}
            hasMap={!!drawing?.fit}
            askHref={work.siteKind === 'purchase' ? null : contributePath(work.recordId, 'pin')}
            t={t}
            className="mt-3"
          />
          <HowWeKnow work={work} lang={lang} t={t} about={about} className="mt-3" />
        </section>

        <section aria-labelledby="story-h" className="mt-8">
          <h2 id="story-h" className="text-title font-semibold text-fg">
            {t('work.story.heading')}
          </h2>
          <StoryTimeline steps={story} lang={lang} t={t} kinds={kinds} className="mt-4" />
        </section>

        <AiExplanation recordId={work.recordId} className="mt-8" />
        <IndicatorList indicators={work.indicators} sourceUrls={sourceUrls} className="mt-8" />

        <section aria-labelledby="fields-h" className="mt-8">
          <h2 id="fields-h" className="text-title font-semibold text-fg">
            {t('work.fields.heading')}
          </h2>
          <p className="mt-1 text-small text-muted">{t('work.fields.intro')}</p>
          <PublishedFields groups={groups} lang={lang} t={t} className="mt-3" />
        </section>

        <section aria-labelledby="records-h" id="records" className="mt-8 scroll-mt-20">
          <h2 id="records-h" className="text-title font-semibold text-fg">
            {t('work.records.heading')}
          </h2>
          <p className="mt-1 text-small text-muted">{t('work.records.intro')}</p>
          <RecordList records={work.records} requested={requested} lang={lang} t={t} />
        </section>

        <CitizenMedia workId={work.workId} className="mt-8" />
        <ContributeEntry recordId={work.recordId} canConfirm={work.places.some((p) => p.placeKey)} className="mt-8" />
        <Letter work={work} lang={lang} t={t} className="mt-8" />

        <aside className="mt-8 rounded-card border border-line bg-surface-2 p-4" data-testid="correction-entry">
          <h2 className="text-body font-semibold text-fg">{t('work.correct.title')}</h2>
          <p className="mt-1 text-small text-muted">{t('work.correct.body')}</p>
          <Link href={correctionPath(work.recordId)} className={buttonClass('outline', 'mt-3 no-underline')}>
            {t('work.correct.action')}
          </Link>
        </aside>
      </article>
    </PageFrame>
  );
}
