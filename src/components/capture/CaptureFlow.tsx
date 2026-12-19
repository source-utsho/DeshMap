'use client';

// The capture flow (docs/DESIGN.md "Capture and Find it", docs/LOCATE.md method 8): a photo, which
// work it is of, its before / during / after tag, then — for a work with a pin or a line — "Is this
// the site?", or — for a work with no exact site — "Pin it here", off by default. One primary
// action, "Send"; nothing at all is sent before it is pressed (the photo is uploaded then, too).
//
// The phone's position stays on the phone: it picks the zoom-12 tiles around it (only their numbers
// are requested), measures the distances here, and decides here whether to ask "Is this the site?".
// It leaves the phone only as the pin of "Pin it here", when the person has turned that on. A photo
// that carries its own place (EXIF GPS) is drawn again without it before upload unless the person
// turns on "Also send the place stored in the photo" (src/lib/contrib/photo-place.ts): only then do
// moderators see it, and only then can the photo count as a yes for a pin near it.
//
// On a good fix (± 50 m or better) it also fetches the LGED road tiles of the same block
// (/api/roads/12/x/y, tile numbers only) and says here which road the phone is on (./road-snap.ts),
// with the works whose title names that road (while the gate road_named is on). Those have no site:
// none is chosen for the person, and choosing one goes on to "Pin it here". Nothing about the road is
// sent; it is kept in the flow for the road's own questions later.
//
// THE CALL X2 MAKES (the camera pane's shutter, docs/handoff/41-x4-capture.md):
//
//   const { CaptureFlow } = await import('@/components/capture/CaptureFlow');
//   <CaptureFlow photo={blob} fix={{ lng, lat, accuracy }} near={worksOfItsZ12Tiles} prefer={shutterRid} onClose={back} />
//
// Every prop is optional: without `photo` the flow offers the phone's camera through the file
// picker; without `fix` it offers "use my position" (asked on a tap, never by itself); without
// `near` it fetches /api/near for the tiles around the fix (and without `roads`, /api/roads); `recordId` + `work` start on a chosen
// work (Find it, a story). The props are read once, when the flow mounts: give it a new `key` for
// each new shot (key={shotId}). A shutter still drawn from the camera stream carries no EXIF place,
// so it never counts as a photo-yes; the person's answer to "Is this the site?" does.

import { Camera, ChevronLeft, CircleCheck, ImagePlus, LocateFixed, MapPin, Search, Send } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button, buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { spokenDistance } from '@/components/live/geo-math';
import { SiteConfirm } from '@/components/contrib/SiteConfirm';
import { call, fileImageType, fitForUpload, uploadPhoto } from '@/lib/contrib/client';
import { photoPlace, withoutPlace, type PhotoPlace } from '@/lib/contrib/photo-place';
import { accuracyWords, pinHereBlocked, PIN_HERE_ZOOM, shouldAsk, type ConfirmAnswer, type Fix } from '@/lib/contrib/confirm';
import { defaultPhotoTag, PHOTO_TAGS, type PhotoTag } from '@/lib/contrib/rules';
import { ACCEPTED_IMAGE_TYPES } from '@/lib/contrib/sniff';
import { GPS_LIST_M } from '@/components/camera/ar-math';
import { StageChip } from '@/components/ui/StageChip';
import { formatMonthYear, formatNumber } from '@/lib/format';
import type { StageKey } from '@/lib/i18n';
import { workPath } from '@/lib/ids';
import { HereDot } from './HereDot';
import { candidatesNear, nearRoads, nearWorks, shapeOf, siteToAsk, type CaptureWork, type NearSite, type NearWork } from './near';
import { roadWorks, ROAD_WORKS_SHOWN, snapToRoad, type RoadLink, type TileRoad } from './road-snap';

export interface CaptureFlowProps {
  /** The shutter's still (X2). Without it the flow asks for a photo. */
  photo?: Blob | null;
  /** Where the phone is, if the caller knows (kept on the phone). */
  fix?: Fix | null;
  /** The works of the zoom-12 tiles around the phone, if the caller has them (/api/near). */
  near?: NearWork[] | null;
  /** The LGED roads of the same tiles, if the caller has them (/api/roads). */
  roads?: TileRoad[] | null;
  /** The work to choose first when it is among the near ones (the camera's shutter: the work it named). */
  prefer?: string | null;
  /** A work chosen already (Find it, a story, ?work= on /capture). */
  work?: CaptureWork | null;
  /** Find it's "I know where this is": say so above the switch (it still starts off). */
  knowsWhere?: boolean;
  /** Back out of the flow (the camera pane, the Find it list). Without it a link to the map is shown. */
  onClose?: () => void;
}

/** A work the person may choose, in the shape the flow needs. */
interface Choice {
  rid: string;
  headlineBn: string | null;
  headlineEn: string | null;
  stage: string | null;
  sites: NearSite[];
  /** Distance from the phone to its nearest site (metres), when known. */
  distanceM: number | null;
  purchase?: boolean;
}

const ACCEPT = ACCEPTED_IMAGE_TYPES.join(',');
const STAGES = new Set(['planned', 'tender_open', 'tender_closed', 'awarded', 'under_way', 'overdue', 'completion_unpublished', 'completed', 'cancelled']);
const asStage = (s: string | null): StageKey => (s && STAGES.has(s) ? (s as StageKey) : 'under_way');

type Status = { kind: 'idle' } | { kind: 'sending'; pct: number } | { kind: 'sent'; partial: string | null } | { kind: 'error'; message: string };

export function CaptureFlow({ photo: given = null, fix: givenFix = null, near: givenNear = null, roads: givenRoads = null, prefer = null, work: givenWork = null, knowsWhere = false, onClose }: CaptureFlowProps) {
  const { lang, t } = useI18n();
  const id = useId();
  const [photo, setPhoto] = useState<Blob | null>(given);
  const [fix, setFix] = useState<Fix | null>(givenFix);
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [near, setNear] = useState<NearWork[] | null>(givenNear);
  const [roads, setRoads] = useState<TileRoad[] | null>(givenRoads);
  const [chosen, setChosen] = useState<Choice | null>(givenWork ? fromWork(givenWork) : null);
  const [tag, setTag] = useState<PhotoTag>(defaultPhotoTag(asStage(givenWork?.stage ?? null)));
  const [answer, setAnswer] = useState<ConfirmAnswer | null>(null);
  const [pinHere, setPinHere] = useState(false);
  // The place stored in the photo: read on the phone; sent only when `keepPlace` is turned on.
  // Both are tied to the photo they were found for, so a new photo starts unread and switched off.
  const [placeOf, setPlaceOf] = useState<{ photo: Blob; place: PhotoPlace } | null>(null);
  const [keepFor, setKeepFor] = useState<Blob | null>(null);
  const place = photo && placeOf?.photo === photo ? placeOf.place : null;
  const keepPlace = photo !== null && keepFor === photo;
  const setKeepPlace = (on: boolean) => setKeepFor(on ? photo : null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Choice[] | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  useEffect(() => {
    if (!photo) return;
    let live = true;
    void photoPlace(photo).then((p) => live && setPlaceOf({ photo, place: p }));
    return () => {
      live = false;
    };
  }, [photo]);

  // The near works of the tiles around the phone (only tile numbers are requested).
  useEffect(() => {
    if (!fix || near) return;
    const ctl = new AbortController();
    nearWorks([fix.lng, fix.lat], ctl.signal).then(setNear, () => setNear([]));
    return () => ctl.abort();
  }, [fix, near]);

  // The LGED roads of the same tiles: only on a fix good enough to tell one road from the next.
  const roadsWanted = fix !== null && fix.accuracy <= GPS_LIST_M;
  useEffect(() => {
    if (!fix || !roadsWanted || roads) return;
    const ctl = new AbortController();
    nearRoads([fix.lng, fix.lat], ctl.signal).then(setRoads, () => setRoads([]));
    return () => ctl.abort();
  }, [fix, roadsWanted, roads]);

  const candidates = useMemo<Choice[]>(
    () =>
      fix && near
        ? candidatesNear([fix.lng, fix.lat], near).map((c) => ({ rid: c.work.rid, headlineBn: c.work.headlineBn, headlineEn: c.work.headlineEn, stage: c.work.stage, sites: c.work.sites, distanceM: c.distanceM }))
        : [],
    [fix, near],
  );
  // The road(s) the phone is on, kept in the flow (a later card asks about the road itself).
  const onRoad = useMemo(() => (roadsWanted && roads ? snapToRoad(fix, roads) : []), [fix, roads, roadsWanted]);
  // Its works without a site, never chosen for the person: not the ones listed above by their pin or
  // line, nor the chosen one (`total` then counts the others).
  const roadList = useMemo(() => roadWorks(onRoad, new Set([...candidates.map((c) => c.rid), ...(chosen ? [chosen.rid] : [])]), ROAD_WORKS_SHOWN), [onRoad, candidates, chosen]);

  // The nearest work with a pin or a line within 300 m is chosen already (DESIGN), unless one was given.
  useEffect(() => {
    if (!chosen && candidates.length) choose(candidates.find((c) => c.rid === prefer) ?? candidates[0]);
    // choose() only sets state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates]);

  function choose(c: Choice) {
    setChosen(c);
    setAnswer(null);
    setPinHere(false);
    setTag(defaultPhotoTag(asStage(c.stage)));
    setResults(null);
  }
  // A work on the road has no site: choosing it goes on to "Pin it here".
  const chooseOnRoad = (w: RoadLink) => choose({ rid: w.rid, headlineBn: w.headlineBn, headlineEn: w.headlineEn, stage: w.stage, sites: [], distanceM: null });

  const locate = () => {
    if (!('geolocation' in navigator)) return setLocating('failed');
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setFix({ lng: p.coords.longitude, lat: p.coords.latitude, accuracy: p.coords.accuracy });
        setLocating('idle');
      },
      () => setLocating('failed'),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    );
  };

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setResults([]);
    const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { credentials: 'same-origin' }).catch(() => null);
    if (!r?.ok) return setResults([]);
    const data = (await r.json()) as { works: { recordId: string; headlineBn: string | null; headlineEn: string | null; stage: string }[] };
    setResults(data.works.slice(0, 6).map((w) => ({ rid: w.recordId, headlineBn: w.headlineBn, headlineEn: w.headlineEn, stage: w.stage, sites: [], distanceM: null })));
  };

  // A work found by search: its sites come with it once chosen (the same as opening its page).
  const chooseFound = async (c: Choice) => {
    choose(c);
    const r = await fetch(`/api/capture/work?id=${encodeURIComponent(c.rid)}`, { credentials: 'same-origin' }).catch(() => null);
    if (r?.ok) {
      const w = (await r.json()) as CaptureWork;
      setChosen((now) => (now?.rid === c.rid ? fromWork(w) : now));
    }
  };

  const site = chosen ? siteToAsk(chosen.sites, fix) : null;
  const ask = site !== null && shouldAsk(fix, shapeOf(site));
  const noSite = chosen !== null && chosen.sites.length === 0 && !chosen.purchase;
  const blocked = pinHereBlocked(fix);
  const sending = status.kind === 'sending';
  const canSend = !!photo && !!chosen && !sending;

  const send = async () => {
    if (!photo || !chosen) return;
    setStatus({ kind: 'sending', pct: 0 });
    let body: Blob;
    // Unless the person chose to send it, a photo that has (or may have) a stored place is drawn
    // again on the phone without it; a JPEG known to carry none goes as it is.
    const strip = !(keepPlace && place === 'gps') && place !== 'none';
    try {
      body = strip ? await withoutPlace(photo) : await fitForUpload(photo as File);
    } catch {
      return setStatus({ kind: 'error', message: t(strip ? 'capture.photoPlace.cantRemove' : 'contrib.photos.unreadable') });
    }
    const up = await uploadPhoto(body, (pct) => setStatus({ kind: 'sending', pct }));
    if (!up.ok) return setStatus({ kind: 'error', message: errorWords(up.code) });
    const sent = await call('/api/contrib', { body: { kind: 'photos', recordId: chosen.rid, photos: [{ mediaId: up.data.mediaId, tag }] } });
    if (!sent.ok) return setStatus({ kind: 'error', message: errorWords(sent.code) });
    // The rest goes as items of their own: an answer, and the pin only when the switch is on.
    const problems: string[] = [];
    if (ask && site && answer) {
      const r = await call('/api/contrib', { body: { kind: 'confirm', recordId: chosen.rid, placeKey: site.key, answer } });
      if (!r.ok) problems.push(errorWords(r.code));
    }
    if (noSite && pinHere && fix && !blocked) {
      const r = await call('/api/contrib', { body: { kind: 'pin', recordId: chosen.rid, lng: fix.lng, lat: fix.lat, zoom: PIN_HERE_ZOOM, accuracy: Math.round(fix.accuracy * 10) / 10 } });
      if (!r.ok) problems.push(errorWords(r.code));
    }
    setStatus({ kind: 'sent', partial: problems.length ? problems.join(' ') : null });
  };

  function errorWords(code: string): string {
    const known: Record<string, Parameters<typeof t>[0]> = {
      offline: 'contrib.error.offline',
      network: 'contrib.error.generic',
      rate_limited: 'contrib.error.rate_limited',
      blocked: 'contrib.page.blocked',
      too_many_pending: 'contrib.error.too_many_pending',
      too_many_unsent: 'contrib.error.too_many_unsent',
      no_such_work: 'contrib.error.no_such_work',
      no_such_site: 'contrib.error.no_such_site',
      already_answered: 'contrib.error.already_answered',
      not_an_image: 'contrib.photos.notImage',
      too_small: 'contrib.photos.tooSmall',
      too_big: 'contrib.photos.tooBig',
    };
    return t((known[code] ?? 'contrib.error.generic') as 'contrib.error.generic');
  }

  const headline = (c: { headlineBn: string | null; headlineEn: string | null; rid: string }) => (lang === 'bn' ? (c.headlineBn ?? c.headlineEn) : (c.headlineEn ?? c.headlineBn)) ?? c.rid;
  const distance = (m: number) => {
    const d = spokenDistance(m);
    const words = d.kind === 'near' ? t('capture.which.distance.near') : t(`capture.which.distance.${d.kind}`, { n: formatNumber(d.value, lang, { maxDecimals: 1 }) });
    return d.kind === 'near' ? words : t('capture.which.distance', { distance: words });
  };

  if (status.kind === 'sent') {
    return (
      <div className="rounded-card border border-line bg-surface px-5 py-7 text-center" role="status" data-testid="capture-sent">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent">
          <CircleCheck aria-hidden className="size-8" />
        </span>
        <h2 className="mt-4 text-title font-semibold text-fg">{t('capture.sent.title')}</h2>
        <p className="mx-auto mt-2 max-w-md text-body text-muted">{t('capture.sent.body')}</p>
        {status.partial && <p className="mx-auto mt-2 max-w-md text-small font-medium text-st-overdue">{t('capture.sent.partial', { why: status.partial })}</p>}
        <div className="mt-6 flex flex-col items-stretch gap-2">
          <Link href="/me" className={buttonClass('primary', 'no-underline')}>
            {t('capture.sent.me')}
          </Link>
          {chosen && (
            <Link href={workPath(chosen.rid)} className={buttonClass('outline', 'no-underline')}>
              {t('capture.sent.work')}
            </Link>
          )}
          {onClose && (
            <Button variant="ghost" onClick={onClose}>
              {t('capture.close')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5" data-testid="capture-flow">
      {onClose && (
        <button type="button" onClick={onClose} className="tap -ml-1 inline-flex min-h-11 items-center gap-1.5 self-start text-small font-medium text-accent">
          <ChevronLeft aria-hidden className="size-4" />
          {t('capture.back')}
        </button>
      )}

      {/* 1. the photo */}
      <section aria-labelledby={`${id}-photo`}>
        <h2 id={`${id}-photo`} className="text-body font-semibold text-fg">
          {t('capture.photo.title')}
        </h2>
        {preview ? (
          <div className="mt-2 flex items-end gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- the photo on the phone itself (blob: URL) */}
            <img src={preview} alt={t('capture.photo.alt')} className="h-32 w-32 rounded-2xl bg-surface-2 object-cover" data-testid="capture-preview" />
            {!given && (
              <button type="button" onClick={() => camera.current?.click()} className="tap min-h-11 text-small font-medium text-accent">
                {t('capture.photo.change')}
              </button>
            )}
          </div>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => camera.current?.click()} className="pressable flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl bg-accent px-3 py-3 text-body font-medium text-on-accent" data-testid="capture-take">
              <Camera aria-hidden className="size-6" />
              {t('capture.photo.take')}
            </button>
            <button type="button" onClick={() => gallery.current?.click()} className="pressable flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-surface px-3 py-3 text-body font-medium text-fg" data-testid="capture-pick">
              <ImagePlus aria-hidden className="size-6" />
              {t('capture.photo.pick')}
            </button>
          </div>
        )}
        {preview && place === 'gps' && (
          <div className="mt-3 rounded-card border border-line bg-surface p-3" data-testid="photo-place">
            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                role="switch"
                checked={keepPlace}
                onChange={(e) => setKeepPlace(e.target.checked)}
                className="mt-1 size-5 flex-none accent-[var(--accent)]"
                data-testid="photo-place-switch"
              />
              <span>
                <span className="block text-body font-semibold text-fg">{t('capture.photoPlace.label')}</span>
                <span className="block text-small text-muted">{t('capture.photoPlace.detail')}</span>
              </span>
            </label>
            {!keepPlace && <p className="mt-2 text-caption text-muted" data-testid="photo-place-off">{t('capture.photoPlace.off')}</p>}
          </div>
        )}
        {[camera, gallery].map((ref, i) => (
          <input
            key={i}
            ref={ref}
            type="file"
            accept={ACCEPT}
            {...(i === 0 ? { capture: 'environment' as const } : {})}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            data-testid={i === 0 ? 'capture-camera-input' : 'capture-input'}
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (file && (await fileImageType(file))) setPhoto(file);
              else if (file) setStatus({ kind: 'error', message: t('contrib.photos.notImage') });
            }}
          />
        ))}
      </section>

      {/* 2. which work */}
      <section aria-labelledby={`${id}-which`}>
        <h2 id={`${id}-which`} className="text-body font-semibold text-fg">
          {t('capture.which.title')}
        </h2>
        {chosen && (
          <div className="mt-2 rounded-card border border-accent bg-accent-soft/40 p-3" data-testid="capture-chosen" data-rid={chosen.rid}>
            <p className="text-caption font-medium text-muted">{chosen.distanceM !== null && candidates[0]?.rid === chosen.rid ? t('capture.which.nearest') : t('capture.which.chosen')}</p>
            <p className="clamp-2 text-body font-semibold text-fg">{headline(chosen)}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-small text-muted">
              <span className="inline-flex items-center gap-1">
                <MapPin aria-hidden className="size-4" />
                {chosen.sites.length ? t('capture.which.hasSite') : t('capture.which.noSite')}
              </span>
              {chosen.distanceM !== null && <span>{distance(chosen.distanceM)}</span>}
            </p>
          </div>
        )}
        {candidates.filter((c) => c.rid !== chosen?.rid).length > 0 && (
          <>
            <p className="mt-3 text-caption font-medium text-muted">{t('capture.which.near')}</p>
            <ul className="mt-1 flex flex-col gap-1.5" data-testid="capture-candidates">
              {candidates
                .filter((c) => c.rid !== chosen?.rid)
                .slice(0, 5)
                .map((c) => (
                  <li key={c.rid}>
                    <button type="button" onClick={() => choose(c)} className="pressable flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3 py-2 text-left text-small text-fg" data-testid="capture-candidate">
                      <span className="clamp-2 min-w-0">{headline(c)}</span>
                      <span className="flex-none text-caption text-muted">{c.distanceM !== null && distance(c.distanceM)}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
        {!fix && !givenWork && (
          <div className="mt-2">
            <Button variant="outline" className="w-full" onClick={locate} busy={locating === 'busy'} icon={<LocateFixed aria-hidden className="size-5" />} data-testid="capture-locate">
              {locating === 'busy' ? t('capture.which.locating') : t('capture.which.locate')}
            </Button>
            <p className="mt-1 text-caption text-muted">{locating === 'failed' ? t('capture.which.locateFailed') : t('capture.which.locateNote')}</p>
          </div>
        )}
        {onRoad.length > 0 && (
          <div className="mt-3" data-testid="capture-road" data-road={onRoad.map((r) => r.code).join(' ')}>
            <p className="text-caption font-medium text-muted">{onRoad.length > 1 ? t('capture.road.onMany') : t('capture.road.on')}</p>
            <ul className="mt-0.5">
              {onRoad.map((r) => (
                <li key={r.code} className="text-small font-semibold text-fg" lang={r.name ? 'en' : undefined}>
                  {r.name ?? t('capture.road.noName')}
                </li>
              ))}
            </ul>
            <p className="text-caption text-muted">{t('capture.road.source')}</p>
          </div>
        )}
        {roadList.works.length > 0 && (
          <div className="mt-3" data-testid="capture-road-works">
            <p className="text-caption font-medium text-muted">{onRoad.length > 1 ? t('capture.road.worksMany') : t('capture.road.works')}</p>
            <ul className="mt-1 flex flex-col gap-1.5">
              {roadList.works.map((w) => (
                <li key={w.rid}>
                  <button type="button" onClick={() => chooseOnRoad(w)} className="pressable flex min-h-11 w-full flex-col items-start gap-1 rounded-2xl border border-line bg-surface px-3 py-2 text-left text-small text-fg" data-testid="capture-road-work" data-rid={w.rid}>
                    <span className="clamp-2">{headline(w)}</span>
                    {/* Many titles read alike ("Road work in … Upazila"): the month of the stage tells them apart. */}
                    <span className="flex flex-wrap items-center gap-x-2 text-caption text-muted">
                      <StageChip stage={asStage(w.stage)} lang={lang} size="sm" />
                      {w.date && <span>{formatMonthYear(w.date, lang)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {roadList.total > roadList.works.length && <p className="mt-1 text-caption text-muted" data-testid="capture-road-more">{t('capture.road.more', { n: roadList.total - roadList.works.length })}</p>}
            <p className="mt-1 text-caption text-muted">{t('capture.road.basis')}</p>
          </div>
        )}
        {fix && near && candidates.length === 0 && !chosen && roadList.works.length === 0 && (roads !== null || !roadsWanted) && <p className="mt-2 text-small text-muted">{t('capture.which.none')}</p>}
        <form
          className="mt-3 flex gap-2"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <label className="sr-only" htmlFor={`${id}-q`}>
            {t('capture.which.search')}
          </label>
          <input id={`${id}-q`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('capture.which.search')} title={t('capture.which.searchHint')} className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-body text-fg" data-testid="capture-search" />
          <button type="submit" aria-label={t('capture.which.search')} className="pressable flex size-11 flex-none items-center justify-center rounded-full border border-line bg-surface text-fg">
            <Search aria-hidden className="size-5" />
          </button>
        </form>
        {results && (
          <ul className="mt-2 flex flex-col gap-1.5" data-testid="capture-results">
            {results.length === 0 && <li className="text-small text-muted">{t('capture.which.noResults')}</li>}
            {results.map((c) => (
              <li key={c.rid}>
                <button type="button" onClick={() => void chooseFound(c)} className="pressable flex min-h-11 w-full items-center rounded-2xl border border-line bg-surface px-3 py-2 text-left text-small text-fg">
                  <span className="clamp-2">{headline(c)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 3. about the photo and the site */}
      {chosen && (
        <section className="flex flex-col gap-4" aria-label={t('capture.tag.title')}>
          <fieldset>
            <legend className="mb-1 text-small font-medium text-fg">{t('capture.tag.title')}</legend>
            <div className="grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1">
              {PHOTO_TAGS.map((p) => (
                <label key={p} className={cn('pressable flex h-11 cursor-pointer items-center justify-center rounded-full px-1 text-center text-small font-medium', tag === p ? 'bg-surface text-fg shadow-[0_0_0_1px_var(--line)]' : 'text-muted')}>
                  <input type="radio" name={`${id}-tag`} value={p} checked={tag === p} onChange={() => setTag(p)} className="sr-only" />
                  {t(`contrib.tag.short.${p}`)}
                </label>
              ))}
            </div>
          </fieldset>

          {ask && site && <SiteConfirm value={answer} onChange={setAnswer} />}

          {noSite && (
            <div className="rounded-card border border-line bg-surface p-4" data-testid="pin-here">
              {knowsWhere && <p className="mb-2 text-small text-fg">{t('capture.pinHere.knows')}</p>}
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  role="switch"
                  checked={pinHere}
                  disabled={blocked !== null}
                  onChange={(e) => setPinHere(e.target.checked)}
                  className="mt-1 size-5 flex-none accent-[var(--accent)]"
                  data-testid="pin-here-switch"
                />
                <span>
                  <span className="block text-body font-semibold text-fg">{t('capture.pinHere.label')}</span>
                  <span className="block text-small text-muted">
                    {fix ? t('capture.pinHere.detail', { m: formatNumber(accuracyWords(fix.accuracy), lang) }) : t('capture.pinHere.detailNoFix')}
                  </span>
                </span>
              </label>
              {blocked === 'no_position' && (
                <div className="mt-2">
                  <p className="text-small text-muted">{t('capture.pinHere.noPosition')}</p>
                  <Button variant="outline" className="mt-2" onClick={locate} busy={locating === 'busy'} icon={<LocateFixed aria-hidden className="size-5" />}>
                    {t('capture.pinHere.getPosition')}
                  </Button>
                </div>
              )}
              {blocked === 'too_rough' && fix && <p className="mt-2 text-small font-medium text-fg">{t('capture.pinHere.tooRough', { m: formatNumber(accuracyWords(fix.accuracy), lang) })}</p>}
              {pinHere && fix && !blocked ? (
                <div className="mt-3 flex flex-col gap-2">
                  <HereDot fix={fix} sites={(near ?? []).flatMap((w) => w.sites)} />
                  <p className="text-small text-fg" data-testid="pin-here-on">{t('capture.pinHere.on')}</p>
                </div>
              ) : (
                <p className="mt-2 text-caption text-muted" data-testid="pin-here-off">{t('capture.pinHere.off')}</p>
              )}
            </div>
          )}
        </section>
      )}

      {/* the one primary action */}
      <div className="sticky bottom-0 -mx-4 border-t border-line bg-bg/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur supports-[backdrop-filter]:bg-bg/85">
        {status.kind === 'error' && (
          <p role="alert" className="mb-2 text-small font-medium text-st-overdue" data-testid="capture-error">
            {status.message}
          </p>
        )}
        {!photo ? <p className="mb-2 text-caption text-muted">{t('capture.needPhoto')}</p> : !chosen ? <p className="mb-2 text-caption text-muted">{t('capture.needWork')}</p> : null}
        {sending && <p className="mb-2 text-caption text-muted" aria-live="polite">{t('capture.photo.uploading', { pct: formatNumber(status.pct, lang) })}</p>}
        <Button variant="primary" className="w-full" onClick={() => void send()} busy={sending} disabled={!canSend} icon={<Send aria-hidden className="size-5" />} data-testid="capture-send">
          {t('capture.send')}
        </Button>
        <p className="mt-2 text-center text-caption text-muted" data-testid="capture-privacy">
          {pinHere && noSite ? t('capture.pinHere.on') : keepPlace && place === 'gps' ? t('capture.photoPlace.footer') : t('capture.privacy')}
        </p>
      </div>
    </div>
  );
}

function fromWork(w: CaptureWork): Choice {
  return { rid: w.rid, headlineBn: w.headlineBn, headlineEn: w.headlineEn, stage: w.stage, sites: w.sites, distanceM: null, purchase: w.purchase };
}
