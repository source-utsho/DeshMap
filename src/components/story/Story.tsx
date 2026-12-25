// A work as a story (docs/DESIGN.md "Stories"): full screen, in parts tapped through — what and
// where, the money, the timeline, who, people's photos (only when there are some), how we know
// where. Drawn on the server from the work page's own parts (getWork, MiniMap, StoryTimeline,
// HowWeKnow, AiExplanation), so the words and the drawings arrive as HTML and the map route's
// JavaScript pays nothing; StoryViewer.tsx (client) shows one part at a time and moves on.
//
// `overlay`: opened from the map (src/app/@story/(.)s/[recordId], over the panes). `page`: opened
// from a link (src/app/s/[recordId]), the same story as a page of its own.

import { Building, HardHat } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AiExplanation } from '@/components/ai/AiExplanation';
import { PhotoGallery, type GalleryPhoto } from '@/components/contrib/PhotoGallery';
import { FollowButton } from '@/components/follow/FollowButton';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { ShareButton } from '@/components/share/ShareButton';
import { DateText } from '@/components/ui/DateText';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { Money } from '@/components/ui/Money';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { StageChip } from '@/components/ui/StageChip';
import { AboutPlaceLine } from '@/components/work/AboutHere';
import { HowWeKnow } from '@/components/work/HowWeKnow';
import { MiniMap } from '@/components/work/MiniMap';
import { PlaceHintLine } from '@/components/work/PlaceHint';
import { miniMapDrawing } from '@/components/work/minimap-data';
import { printedDistrict, projectPlaceSource, unplacedReason, writtenLocation } from '@/components/work/minimap';
import { buildStory } from '@/components/work/story';
import { StoryTimeline } from '@/components/work/StoryTimeline';
import { workHeadline } from '@/components/work/WorkCard';
import { officeNameFor } from '@/lib/ai/organizations';
import { authorOf } from '@/lib/auth/viewer';
import { memberRecordIds } from '@/lib/contrib/places';
import { PHOTO_TAGS } from '@/lib/contrib/rules';
import { listForRecords } from '@/lib/contrib/store';
import { getWork, type WorkFull } from '@/lib/data';
import { getAboutForWork } from '@/lib/data/about';
import { getPlaceHintRows } from '@/lib/data/place-hints';
import { placeHints } from '@/lib/loc/hint';
import { daysUntil, formatNumber, formatPercent, formatTaka } from '@/lib/format';
import { placeName, stageDateLabel, valueKindLabel, workTypeLabel, type Lang, type RecordKind, type Translator, type ValueKind } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { firmPath, officePath, workPath } from '@/lib/ids';
import { homeHref } from '@/lib/map/home-link';
import { storyMoney, storyParts, whereFallback, type StoryPart } from './story-facts';
import { StoryOriginalTitle } from './StoryOriginalTitle';
import { StoryViewer } from './StoryViewer';

export interface StoryProps {
  recordId: string;
  mode: 'overlay' | 'page';
}

/** People's approved photos of the work, before → during → after; nobody's waiting ones. */
async function approvedPhotos(workId: string): Promise<GalleryPhoto[]> {
  try {
    const recordIds = await memberRecordIds(workId);
    // No author: a story shows only what a moderator approved (the work page shows the visitor's own waiting items).
    const { approved } = await listForRecords(recordIds, authorOf({ identityId: null, account: null }));
    return approved
      .filter((c) => c.kind === 'photos')
      .flatMap((c) => c.photos)
      .sort((a, b) => PHOTO_TAGS.indexOf(a.tag) - PHOTO_TAGS.indexOf(b.tag));
  } catch (err) {
    // A story never fails for its photos.
    console.error('story photos not read', err instanceof Error ? err.message : err);
    return [];
  }
}

function PartHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h3 id={id} className="text-small font-semibold tracking-normal text-muted">
      {children}
    </h3>
  );
}

function MoneyPart({ work, lang, t }: { work: WorkFull; lang: Lang; t: Translator }) {
  const m = storyMoney(work);
  const days = work.card.keyDate ? daysUntil(work.card.keyDate) : null;
  // What each amount shown is, in plain words.
  const explain: ValueKind[] = m.contract !== null ? (m.estimate !== null ? ['contract', 'estimate'] : ['contract']) : m.value !== null && m.valueKind ? [m.valueKind] : [];
  return (
    <div className="flex flex-col gap-4">
      {m.contract !== null ? (
        <Money taka={m.contract} kind="contract" lang={lang} size="page" />
      ) : m.printed ? (
        <span className="inline-flex flex-col" data-testid="story-value-foreign">
          <span className="text-caption text-muted">{valueKindLabel('contract', lang)}</span>
          <span className="num text-[1.875rem] leading-[2.5rem] font-bold text-fg">
            {m.printed.currency === 'USD'
              ? t('work.money.usd', { amount: formatNumber(m.printed.amount, lang, { maxDecimals: 2 }) })
              : t('work.money.foreign', { amount: formatNumber(m.printed.amount, lang, { maxDecimals: 2 }), currency: m.printed.currency })}
          </span>
        </span>
      ) : m.inLetter ? (
        <p className="text-body font-semibold text-fg">{t('work.money.inLetter')}</p>
      ) : m.value !== null ? (
        <Money taka={m.value} kind={m.valueKind ?? undefined} lang={lang} size="page" />
      ) : (
        <p className="text-body text-muted">{t('story.money.none')}</p>
      )}
      {m.contract !== null && m.contracts > 1 && <p className="-mt-3 text-caption text-muted">{t('work.value.contracts', { n: m.contracts })}</p>}
      {m.estimate !== null && <Money taka={m.estimate} kind="estimate" lang={lang} />}
      {m.difference !== null && (
        <p className="text-body text-fg" data-testid="story-compare">
          {Math.abs(m.difference) < 0.005
            ? t('story.money.same')
            : t('story.money.both', { share: formatPercent(Math.abs(m.difference), lang), direction: t(m.difference < 0 ? 'story.money.less' : 'story.money.more') })}
        </p>
      )}
      {work.card.keyDate && (
        <p className="text-small text-muted">
          {stageDateLabel(work.card.stage, lang, (days ?? 0) < 0, { recordId: work.recordId })} <DateText date={work.card.keyDate} lang={lang} className="font-medium text-fg" />
        </p>
      )}
      {explain.length > 0 && (
        <ul className="flex flex-col gap-1.5 border-t border-line pt-3 text-small text-muted">
          {explain.map((k) => (
            <li key={k}>{t(`story.money.explain.${k}`)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function WhoPart({ work, lang, t }: { work: WorkFull; lang: Lang; t: Translator }) {
  const office = work.office;
  const firm = work.firm;
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-card border border-line bg-surface p-4" data-testid="story-firm">
        <p className="flex items-center gap-2 text-small text-muted">
          <HardHat aria-hidden className="size-4 flex-none" />
          {t('story.who.firm')}
        </p>
        {firm ? (
          <>
            <Link href={firmPath(firm.firmId)} className="mt-1 inline-flex min-h-11 items-center text-card font-semibold break-words">
              {firm.name}
            </Link>
            {firm.nContracts !== null && firm.nContracts > 0 && <p className="text-small text-muted">{t('story.who.firm.works', { n: firm.nContracts })}</p>}
            {firm.totalTaka !== null && <p className="num text-small text-muted">{formatTaka(firm.totalTaka, lang)}</p>}
          </>
        ) : (
          <p className="mt-1 text-body text-fg">{t('story.who.firm.none')}</p>
        )}
      </div>
      <div className="rounded-card border border-line bg-surface p-4" data-testid="story-office">
        <p className="flex items-center gap-2 text-small text-muted">
          <Building aria-hidden className="size-4 flex-none" />
          {t('story.who.office')}
        </p>
        {office ? (
          <>
            <Link href={officePath(office.officeId)} className="mt-1 inline-flex min-h-11 items-center text-card font-semibold break-words">
              {officeNameFor(office.name, lang)}
            </Link>
            {office.place && <p className="text-small text-muted">{placeName(office.place, lang)}</p>}
            {office.nWorks !== null && office.nWorks > 0 && <p className="text-small text-muted">{t('story.who.office.works', { n: office.nWorks })}</p>}
          </>
        ) : (
          <p className="mt-1 text-body text-fg">{t('story.who.office.none')}</p>
        )}
      </div>
    </div>
  );
}

export async function Story({ recordId, mode }: StoryProps) {
  const work = await getWork(recordId);
  if (!work) notFound();
  const { lang, t } = await getT();
  const { card } = work;
  const headline = workHeadline(card, lang);
  const original = work.titleEn ?? work.titleBn;
  const TypeIcon = WORK_TYPE_ICONS[card.workType];
  const kinds: Record<string, RecordKind> = Object.fromEntries(work.records.map((r) => [r.recordId, r.kind]));
  const [drawing, photos, hintRows, about] = await Promise.all([
    miniMapDrawing(work),
    approvedPhotos(work.workId),
    work.bestPrecision <= 2 ? Promise.resolve([]) : getPlaceHintRows(work.recordId),
    work.bestPrecision <= 2 ? Promise.resolve([]) : getAboutForWork(work.workId),
  ]);
  // Beside an "about here" marker the place hint is not said: one possibility, once.
  const hints = about.length > 0 ? [] : placeHints(hintRows, lang);
  const parts = storyParts(photos.length > 0);
  const citizenPin = work.places.some((p) => p.precision === 1 && p.source === 'citizen');
  const mapPlace = work.trail.at(-1)?.placeId ?? null;
  const HeadingTag = mode === 'page' ? 'h1' : 'h2';
  const placeSource = projectPlaceSource(work.places);
  const written = drawing ? null : writtenLocation(work.records);
  const why = drawing ? null : unplacedReason(work.places);
  const printed = drawing ? null : printedDistrict(work.records);
  const purchase = work.siteKind === 'purchase';

  const body: Record<StoryPart, React.ReactNode> = {
    what: (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <StageChip stage={card.stage} lang={lang} planStale={card.planStale} />
          <span className="inline-flex items-center gap-1.5 text-small text-muted">
            <TypeIcon aria-hidden className="size-4 flex-none" />
            {workTypeLabel(card.workType, lang)}
          </span>
        </div>
        <HeadingTag className="text-page font-bold text-fg" data-testid="story-headline">
          {headline}
        </HeadingTag>
        {/* Clamped to three lines with a "more" button: titles that list a dozen sites made this
            part 1,700 px tall and pushed the map and the explanation far down (X3 check). */}
        {original && original !== headline && <StoryOriginalTitle text={original} lang={work.titleEn ? 'en' : 'bn'} label={t('work.title.original')} />}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-muted">
          {card.place ? <span>{placeName(card.place, lang)}</span> : <span>{t('work.meta.unplaced')}</span>}
          <PrecisionBadge precision={card.precision} lang={lang} />
        </p>
        <AboutPlaceLine marks={about} lang={lang} t={t} />
        <MiniMap
          drawing={drawing}
          stage={card.stage}
          workType={card.workType}
          officeDistrict={work.officeDistrict}
          citizenPin={citizenPin}
          writtenPlace={written}
          unplacedReason={why}
          printedDistrict={printed}
          placeSource={placeSource}
          purchase={purchase}
          lang={lang}
          t={t}
        />
        <AiExplanation recordId={work.recordId} className="mt-2" />
      </div>
    ),
    money: <MoneyPart work={work} lang={lang} t={t} />,
    timeline: <StoryTimeline steps={buildStory(work)} lang={lang} t={t} kinds={kinds} />,
    who: <WhoPart work={work} lang={lang} t={t} />,
    photos: (
      <div className="flex flex-col gap-3">
        <p className="text-small text-muted">{t('story.photos.note')}</p>
        <ClientMessages namespaces={['contrib']}>
          <PhotoGallery photos={photos} />
        </ClientMessages>
      </div>
    ),
    where: (
      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body text-fg">
          {card.place ? <span>{placeName(card.place, lang)}</span> : <span>{t('work.meta.unplaced')}</span>}
          <PrecisionBadge precision={card.precision} lang={lang} />
        </p>
        {/* Most works at union, upazila or district precision have no particular way of knowing to
            tell: the part then says what the small map says, never nothing (PLAN item 5). */}
        <HowWeKnow
          work={work}
          lang={lang}
          t={t}
          titled={false}
          about={about}
          aboutMarked={false}
          fallback={whereFallback({ drawing, citizenPin, placeSource, purchase, unplacedReason: why, officeDistrict: work.officeDistrict, printedDistrict: printed, writtenPlace: written, places: work.places }, lang, t)}
        />
        <PlaceHintLine hints={hints} href={`${workPath(work.recordId)}#where-h`} t={t} />
      </div>
    ),
  };

  const titles: Record<StoryPart, string> = {
    what: t('story.part.what'),
    money: t('story.part.money'),
    timeline: t('story.part.timeline'),
    who: t('story.part.who'),
    photos: t('story.part.photos'),
    where: t('story.part.where'),
  };

  return (
    <ClientMessages namespaces={['story']}>
      <StoryViewer
        mode={mode}
        recordId={work.recordId}
        stage={card.stage}
        label={t('story.label', { headline })}
        pagePath={workPath(work.recordId)}
        mapPath={homeHref({ place: mapPlace })}
        parts={parts.map((key) => ({
          key,
          title: titles[key],
          content: (
            <>
              <PartHeading id={`story-part-${key}`}>{titles[key]}</PartHeading>
              <div className="mt-3">{body[key]}</div>
            </>
          ),
        }))}
        actions={
          <>
            <FollowButton kind="work" id={work.recordId} className="min-h-11 min-w-0 flex-1 px-3 text-small whitespace-nowrap" />
            <ShareButton kind="work" id={work.recordId} title={headline} iconOnly />
          </>
        }
      />
    </ClientMessages>
  );
}
