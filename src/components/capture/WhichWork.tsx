'use client';

// "Which work is this photo of?" (docs/specs/network-3-posts, C15, C16): what the post sheet begins with
// where the photo came first, from the camera view or /capture. The works near the photo, those that name
// the road it was taken on, any other by the search, or none of these; then the sheet for that page
// (PostSheet.tsx) with the photo in it, and under the page's name what is asked of the work's site. A
// part of the sheet as PageChooser.tsx is, whose rows and search it uses.
//
// The position the photo carries picks the works here, on the phone: the requests name the map squares of
// about 10 km around it, and later the work that was chosen (./near.ts).

import { Check, CircleHelp, Images, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { spokenDistance } from '@/components/live/geo-math';
import { ComposeWords } from '@/components/posts/ComposeWords';
import { roughly } from '@/components/posts/cam-line';
import { PageChooser, PageRow } from '@/components/posts/PageChooser';
import { Picture } from '@/components/posts/Picture';
import { PostDraft, type DraftPhoto } from '@/components/posts/post-draft';
import { PostSheet } from '@/components/posts/PostSheet';
import type { PostSheetPartProps } from '@/components/posts/PostSheetLazy';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { StageChip } from '@/components/ui/StageChip';
import { accuracyWords, CONFIRM_ANSWERS, type Fix } from '@/lib/contrib/confirm';
import { formatMonthYear, formatNumber } from '@/lib/format';
import type { StageKey } from '@/lib/i18n';
import type { SheetPage } from '@/lib/posts/types';
import { candidatesNear, nearRoads, nearWorks, type CaptureWork, type NearWork } from './near';
import { ROAD_WORKS_SHOWN, roadWorks, snapToRoad, type TileRoad } from './road-snap';
import { aboutSite, closeFix, photoToPin, workPage, type WorkSites } from './which-work';

/** The sites of the works that were chosen or offered while this page is open. */
const known = new Map<string, WorkSites>();
/** So many of the works near the photo before "Show more". */
const NEAR_SHOWN = 5;

export function WhichWork(props: PostSheetPartProps) {
  return (
    <ComposeWords>
      <Which {...props} />
    </ComposeWords>
  );
}

function Which({ draft: given, photoFirst, ...frame }: PostSheetPartProps) {
  const { t } = useI18n();
  const [draft] = useState(() => given ?? new PostDraft(frame.by));
  const { photos, words } = useSyncExternalStore(draft.subscribe, draft.get, draft.get);
  const [page, setPage] = useState<SheetPage | null>(() => {
    const before = photoFirst?.work;
    if (before) known.set(before.page.id, before);
    return draft.pageOfWords() ?? before?.page ?? null;
  });
  const photo = photos.at(-1);

  const { onTitle } = frame;
  // Once a page is chosen the title is the sheet's own: it says "Posted" too, when the photo has gone from the draft.
  // It has the focus then as well, for the button that had it is gone; under it stands what is asked of the site.
  const question = page ? null : t(photo ? 'compose.which.title' : 'compose.choose.title');
  useEffect(() => onTitle(question, true), [onTitle, question]);

  const turnTo = (to: SheetPage | null) => {
    draft.turnTo(to);
    setPage(to);
  };
  if (page) {
    return <PostSheet {...frame} page={page} draft={draft} onAnother={() => turnTo(null)} site={page.kind === 'work' && <Site key={page.id} work={page.id} draft={draft} />} />;
  }
  const written = words.trim() !== '';
  return photo ? <Question photo={photo} written={written} onChoose={turnTo} /> : <PageChooser near={[]} written={written} onChoose={turnTo} />;
}

/* ───────────── which work ───────────── */

/** The works and the roads around a point. `null`: on their way. */
function useAround(at: Fix | null) {
  const [turn, setTurn] = useState(0);
  const [works, setWorks] = useState<readonly NearWork[] | 'failed' | null>(null);
  const [roads, setRoads] = useState<readonly TileRoad[] | null>(null);
  useEffect(() => {
    if (!at) return;
    const stop = new AbortController();
    const from: [number, number] = [at.lng, at.lat];
    const still = <T,>(set: (got: T) => void) => (got: T) => void (stop.signal.aborted || set(got));
    nearWorks(from, stop.signal).then(still(setWorks), () => still(setWorks)('failed'));
    // The list of works stands without them.
    nearRoads(from, stop.signal).then(still(setRoads), () => still(setRoads)([]));
    return () => stop.abort();
  }, [at, turn]);
  const again = () => {
    setWorks(null);
    setTurn((n) => n + 1);
  };
  return { works, roads, again };
}

function Question({ photo, written, onChoose }: { photo: DraftPhoto; written: boolean; onChoose: (page: SheetPage) => void }) {
  const { t, lang } = useI18n();
  const at = useMemo(() => closeFix(photo.position), [photo.position]);
  const { works, roads, again } = useAround(at);
  const [all, setAll] = useState(false);

  const near = useMemo(() => (at && works && works !== 'failed' ? candidatesNear([at.lng, at.lat], works) : []), [at, works]);
  const onRoad = useMemo(() => (at && roads ? snapToRoad(at, roads) : []), [at, roads]);
  const named = useMemo(() => roadWorks(onRoad, new Set(near.map(({ work }) => work.rid)), ROAD_WORKS_SHOWN, null, () => true), [onRoad, near]);
  const shown = all ? near : near.slice(0, NEAR_SHOWN);

  const away = (metres: number) => {
    const distance = spokenDistance(metres);
    return distance.kind === 'm' ? t('compose.which.distance.m', { n: formatNumber(distance.value, lang) }) : t('compose.which.distance.near');
  };
  const line = !at
    ? t('compose.which.rough', { distance: roughly(photo.position.accuracy, lang, t) })
    : works === null
      ? t('compose.which.looking')
      : works === 'failed'
        ? t('compose.which.failed')
        : near.length === 0
          ? t('compose.which.nothing')
          : '';

  const offered = (
    <div className="flex flex-col gap-3 empty:hidden" data-testid="which-offered">
      {works === null && at && <Skeleton className="h-14 w-full rounded-card" />}
      {works === 'failed' && (
        <button type="button" onClick={again} className={buttonClass('outline', 'self-start')} data-testid="which-again">
          {t('common.action.retry')}
        </button>
      )}
      {shown.length > 0 && (
        <section aria-labelledby="which-near">
          <h3 id="which-near" className="pb-1 text-caption font-semibold text-muted">
            {t('compose.which.near')}
          </h3>
          <ul className="flex flex-col gap-2">
            {shown.map(({ work, distanceM }) => (
              <li key={work.rid}>
                <PageRow
                  page={workPage(work, lang)}
                  // Works by one office at one place often share a name: the source's own title tells them apart.
                  line={
                    <>
                      {work.title && <span className="clamp-2 break-words text-fg">{work.title}</span>}
                      <span className="block">{away(distanceM)}</span>
                    </>
                  }
                  onChoose={(page) => {
                    known.set(work.rid, { sites: work.sites, purchase: false });
                    onChoose(page);
                  }}
                  data-testid="which-near-work"
                />
              </li>
            ))}
          </ul>
          {near.length > shown.length && (
            <button type="button" onClick={() => setAll(true)} className="tap mt-1 text-small font-medium text-accent" data-testid="which-more">
              {t('compose.which.more', { n: near.length - shown.length })}
            </button>
          )}
        </section>
      )}
      {named.works.length > 0 && (
        <section aria-labelledby="which-road" data-testid="which-road">
          <h3 id="which-road" className="pb-1 text-caption font-semibold text-muted">
            {t('compose.which.road', { road: onRoad.map((road) => road.name).filter(Boolean).join(', ') })}
          </h3>
          <ul className="flex flex-col gap-2">
            {named.works.map((work) => (
              <li key={work.rid}>
                <PageRow
                  page={workPage(work, lang)}
                  // Many titles read alike: the stage and its month tell them apart.
                  line={
                    <span className="mt-1 flex flex-wrap items-center gap-x-2">
                      <StageChip stage={work.stage as StageKey} lang={lang} size="sm" />
                      {work.date && formatMonthYear(work.date, lang)}
                    </span>
                  }
                  onChoose={onChoose}
                  data-testid="which-road-work"
                />
              </li>
            ))}
          </ul>
          {named.total > named.listed && <p className="mt-1 text-small text-muted">{t('compose.which.road.all', { n: named.total })}</p>}
          <p className="mt-1 text-small text-muted">{t('compose.which.road.basis')}</p>
        </section>
      )}
    </div>
  );

  return (
    <PageChooser
      near={[]}
      written={written}
      onChoose={onChoose}
      photo={{
        top: (
          <div className="flex items-center gap-3">
            <Picture picture={photo.picture} alt={t('compose.which.photo')} className="size-18 flex-none rounded-xl bg-surface-2 object-cover" />
            <p role="status" className="text-small text-fg" data-testid="which-line">
              {line}
            </p>
          </div>
        ),
        offered,
        end: (
          <div>
            <button type="button" onClick={() => onChoose({ kind: 'here', id: '', name: t('compose.here.name') })} className={buttonClass('outline', 'w-full')} data-testid="which-none">
              <Images aria-hidden className="size-5" />
              {t('compose.which.none')}
            </button>
            <p className="mt-1 text-small text-muted">{t('compose.which.none.note')}</p>
          </div>
        ),
      }}
    />
  );
}

/* ───────────── the work's site ───────────── */

/** Under the page's name: whether this is the site, or "Pin it here". Only the member's own tap says either (PLAN §2 u). */
function Site({ work: rid, draft }: { work: string; draft: PostDraft }) {
  const [work, setWork] = useState(() => known.get(rid) ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (known.has(rid)) return;
    const stop = new AbortController();
    fetch(`/api/capture/work?id=${encodeURIComponent(rid)}`, { credentials: 'same-origin', signal: stop.signal })
      .then(async (answer) => {
        if (!answer.ok) throw new Error(String(answer.status));
        const got = (await answer.json()) as CaptureWork;
        known.set(rid, got);
        setWork(got);
      })
      .catch(() => stop.signal.aborted || setFailed(true)); // Then nothing is asked: the post needs none of it.
    return () => stop.abort();
  }, [rid]);
  if (failed) return null;
  return work ? <AboutSite work={work} draft={draft} /> : <Skeleton className="h-26 w-full flex-none rounded-card" />;
}

function AboutSite({ work, draft }: { work: WorkSites; draft: PostDraft }) {
  const { t, lang } = useI18n();
  const id = useId();
  const { photos, sending, site: said } = useSyncExternalStore(draft.subscribe, draft.get, draft.get);
  // Asked by the photo the work was chosen for, and it stays the same question whatever photos come later. An
  // answer that was given stays in sight until it goes, also when the next photo is of another spot.
  const [asked] = useState(() => (said ? { key: said.placeKey } : aboutSite(work, photos.at(-1)?.position ?? null)));

  if (asked === null) return null;
  if (asked !== 'pin') {
    return (
      <div className="flex-none rounded-card border border-line bg-surface p-3" data-testid="site-ask">
        <p id={id} className="text-body font-semibold text-fg">
          {t('compose.site.question')}
        </p>
        <div role="group" aria-labelledby={id} aria-describedby={`${id}-note`} className="mt-2 grid grid-cols-3 gap-1.5">
          {CONFIRM_ANSWERS.map((answer) => {
            const Icon = { yes: Check, no: X, not_sure: CircleHelp }[answer];
            const on = said?.answer === answer;
            return (
              <button
                key={answer}
                type="button"
                disabled={sending}
                aria-pressed={on}
                // The same again takes it back.
                onClick={() => draft.answerSite(on ? undefined : { placeKey: asked.key, answer })}
                className={cn('pressable flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 py-1.5 text-center text-small font-medium text-fg', on ? 'border-accent bg-accent-soft' : 'border-line')}
                data-testid={`site-${answer}`}
              >
                <Icon aria-hidden className="size-4" />
                {t(`compose.site.${answer}`)}
              </button>
            );
          })}
        </div>
        <p id={`${id}-note`} className="mt-2 text-small text-muted">
          {t('compose.site.note')}
        </p>
      </div>
    );
  }

  // A pin stays where it was ticked, whatever photos come later.
  const spot = photos.find((photo) => photo.pinHere) ?? photoToPin(photos);
  if (!spot) return null;
  const m = formatNumber(accuracyWords(spot.position.accuracy), lang);
  const rough = closeFix(spot.position) === null;
  return (
    <div className="flex-none rounded-card border border-line bg-surface px-3 py-2" data-testid="pin-here">
      <label className={cn('flex min-h-11 items-start gap-3 py-1', !rough && 'cursor-pointer')}>
        <input
          type="checkbox"
          role="switch"
          checked={spot.pinHere}
          disabled={rough || sending}
          onChange={(event) => draft.pin(event.target.checked ? spot.id : null)}
          aria-describedby={`${id}-spot`}
          className="mt-1 size-5 flex-none accent-[var(--accent)]"
          data-testid="pin-here-switch"
        />
        <span className="min-w-0">
          <span className="block text-body font-semibold text-fg">{t('compose.pin.label')}</span>
          {!rough && (
            <span className="block text-small text-fg" data-testid="pin-here-then">
              {t('compose.pin.then')}
            </span>
          )}
        </span>
      </label>
      <p id={`${id}-spot`} className={cn('pb-1 text-small', rough ? 'text-fg' : 'text-muted')} data-testid="pin-here-spot">
        {t(`compose.pin.${rough ? 'rough' : 'spot'}${photos.length > 1 ? '.nth' : ''}`, { m, n: photos.indexOf(spot) + 1 })}
      </p>
    </div>
  );
}
