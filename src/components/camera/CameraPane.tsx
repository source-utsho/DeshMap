'use client';

// The camera view (docs/DESIGN.md "Camera view"): the rear camera with floating cards for the works
// near the visitor that have an exact site (P1) or a road line (P2), placed by bearing and distance
// against the compass, plain DOM (no three.js, no WebXR). Works known only to their union are
// counted in the tray, never placed. Loaded on demand by the panes (src/components/shell/Panes.tsx).
//
// What leaves the phone: nothing of the camera, and no position, until "পাঠান" / "Send". Works come
// from the tiles API at zoom 12 only (/api/tiles/cards/12/x/y, about 10 km a side; always the nine
// around the phone's own), the union from the outline files that are the same for everyone. Nothing is
// asked for before the start card's button; leaving the pane, opening a story over it or hiding the
// page stops the camera, the GPS and the compass at once.
//
// The shutter draws one frame of the video on the phone (./shutter.ts) and opens the capture flow
// (src/components/capture/CaptureFlow.tsx, loaded on the tap) over the camera; the video is paused and
// the GPS and compass stop while it is open. The flow fetches the works and the LGED roads of the same
// nine zoom-12 tiles (/api/near/12/x/y, /api/roads/12/x/y: tile numbers only); the photo, and the position only as a pin the person turned
// on, leave the phone when "পাঠান" is pressed, never before.
//
// While people's posts are on (`posts`), all of that ends in a member's post instead (network step 3, C15):
// ./PostShutter.tsx has the shutter, which waits for a position, and opens the post sheet; the camera and
// the position are off while a sheet is open. The start card then says what goes with a photo.

import { ArrowUp, Camera, CircleHelp, Eye, List, Map as MapIcon, MapPin, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState, type ComponentType } from 'react';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { askCompass } from '@/components/live/permissions';
import { AreaFinder } from '@/components/live/area';
import { approach, easeAngle, compassPoor, spokenDistance } from '@/components/live/geo-math';
import { LiveSensors, type Fix, type SensorTrouble } from '@/components/live/sensors';
import { NO_POSITION, withReading } from '@/components/posts/photo-fix';
import { insideAnotherApp } from '@/components/posts/post-cam';
import { storyPath } from '@/components/story/story-nav';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { Button } from '@/components/ui/Button';
import { StageChip } from '@/components/ui/StageChip';
import type { PlaceChoice } from '@/components/shell/home-context';
import type { CaptureFlowProps } from '@/components/capture/CaptureFlow';
import type { NearWork } from '@/components/capture/near';
import type { TileRoad } from '@/components/capture/road-snap';
import type { Fix as CaptureFix } from '@/lib/contrib/confirm';
import { stageVar } from '@/lib/design/tokens';
import { formatMonthYear, formatTaka } from '@/lib/format';
import { camera as cameraBn } from '@/lib/i18n/messages/bn/camera';
import { camera as cameraEn } from '@/lib/i18n/messages/en/camera';
import { isPlaceTier, placeName, uiWord, type Lang, type Translator } from '@/lib/i18n';
import type { MessageBundle } from '@/lib/i18n/core';
import { cameraTilePath, tileBlock, type CameraTile, type CameraWork } from '@/lib/map/camera-tile';
import type { Signup } from '@/lib/map/last-place';
import type { NearPlace } from '@/lib/map/nearme';
import { layoutCards, listReason, readCompass, SHUTTER_M, THIS_ROAD_M, visibleFov, worksNear, type Near, type OrientationLike } from './ar-math';
import { CameraReturnLazy, PostShutterLazy } from './PostShutterLazy';
import { grabFrame, shotFix } from './shutter';

export interface CameraPaneProps {
  /** The pane is the one chosen: the camera and sensors run only while this is true and no story covers it. */
  active: boolean;
  /** Back to the map with the sheet's list of works open. */
  onList: () => void;
  /** Back to the map as it was. */
  onMap?: () => void;
  /** The data version (tile addresses carry it). */
  version?: string | null;
  /** Opens a work's story, with the list its next/previous walk. */
  openStory?: (recordId: string, queue: readonly string[]) => void;
  /** The tray's "List": the union's sheet on the map. */
  onPlace?: (choice: PlaceChoice) => void;
  /** People's posts are on: a photo is a member's post. */
  posts?: Signup['posts'];
}

type Phase = 'start' | 'starting' | 'on' | 'refused' | 'nocamera';
type Compass = { seen: boolean; accuracy: number | null };
/** One press of the shutter: the still, what the flow is handed, and the flow itself (loaded on the tap). */
interface Shot {
  id: number;
  photo: Blob;
  fix: CaptureFix | null;
  near: NearWork[] | null;
  /** The LGED roads of the same tiles: the flow says which road the phone is on. */
  roads: TileRoad[] | null;
  /** The work the shutter named (nearest within SHUTTER_M): the flow chooses it first. */
  prefer: string | null;
  Flow: ComponentType<CaptureFlowProps>;
  words: MessageBundle;
}

/** Turned on in this visit: coming back to the pane starts it again without the card. */
let wanted = false;
const tileCache = new Map<string, Promise<CameraTile>>();
const area = new AreaFinder();
/** The compass gets this long to say something before the view falls back to the list. */
const COMPASS_WAIT_MS = 3000;
/** Cards stand below the top band (why "about", the edge counts). */
const TOP_BAND = 112;
/** A card's size (CSS px); the frame loop scales it down for far works. */
const CARD_W = 236;
const CARD_H = 112;

function loadTile(x: number, y: number, version: string | null | undefined): Promise<CameraTile> {
  const path = cameraTilePath(x, y, version);
  let p = tileCache.get(path);
  if (!p) {
    p = fetch(path, { credentials: 'same-origin' }).then((r) => (r.ok ? (r.json() as Promise<CameraTile>) : Promise.reject(new Error(String(r.status)))));
    p.catch(() => tileCache.delete(path));
    tileCache.set(path, p);
  }
  return p;
}

/** The flow's words (the map route sends neither namespace whole), only in the language being read. */
async function flowWords(lang: Lang): Promise<MessageBundle> {
  const [{ contrib }, { capture }] = await (lang === 'bn'
    ? Promise.all([import('@/lib/i18n/messages/bn/contrib'), import('@/lib/i18n/messages/bn/capture')])
    : Promise.all([import('@/lib/i18n/messages/en/contrib'), import('@/lib/i18n/messages/en/capture')]));
  return { contrib, capture };
}

function headlineOf(w: CameraWork, lang: Lang): string {
  return (lang === 'bn' ? w.hb || w.he : w.he || w.hb) || w.ti || uiWord('noTitle', lang);
}

/** "১২০ মিটার": rounded as DESIGN says distances (never exact); null under 20 m. */
function metresText(metres: number, t: Translator): string | null {
  const d = spokenDistance(metres);
  return d.kind === 'near' ? null : d.kind === 'm' ? t('camera.distance.m', { n: d.value }) : t('camera.distance.km', { n: d.value });
}

/** "প্রায় ১২০ মিটার" / "খুব কাছে". */
function distanceText(metres: number, t: Translator): string {
  const m = metresText(metres, t);
  return m ? t('camera.distance.about', { distance: m }) : t('camera.distance.near');
}

export function CameraPane(props: CameraPaneProps) {
  const { lang } = useI18n();
  const messages = useMemo(() => ({ camera: lang === 'bn' ? cameraBn : cameraEn }), [lang]);
  return (
    <I18nProvider lang={lang} messages={messages}>
      <CameraView {...props} />
    </I18nProvider>
  );
}

function CameraView({ active, onList, onMap, version, openStory, onPlace, posts }: CameraPaneProps) {
  const { lang, t } = useI18n();
  const [phase, setPhase] = useState<Phase>(() => (wanted ? 'starting' : 'start'));
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  const [fix, setFix] = useState<Fix | null>(null);
  const [trouble, setTrouble] = useState<SensorTrouble | null>(null);
  const [compass, setCompass] = useState<Compass>({ seen: false, accuracy: null });
  const [waited, setWaited] = useState(false);
  const [tiles, setTiles] = useState<Record<string, CameraTile>>({});
  const [failed, setFailed] = useState(false);
  const [place, setPlace] = useState<NearPlace | null>(null);
  const [chosenList, setChosenList] = useState(false);
  const [help, setHelp] = useState(false);
  const [calibrated, setCalibrated] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [taking, setTaking] = useState(false);
  const shots = useRef(0);
  const shutter = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const asking = useRef(false);
  const heading = useRef<number | null>(null);
  const [cardW, setCardW] = useState(CARD_W);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => setCardW(Math.min(CARD_W, el.clientWidth - 48));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // A story opened from a card (/s/<rid>, drawn over the panes) leaves the pane chosen but covered:
  // nothing of the camera runs under it, and Back to the map's address starts it again (X2 check).
  const uncovered = usePathname() === '/';
  const shown = active && uncovered;
  // Posts: a sheet is open over the camera (the Join sheet, the post sheet, which has a camera of its own).
  const [held, setHeld] = useState(false);
  const [picture, setPicture] = useState(false);
  const running = shown && visible && phase !== 'start' && !held;
  const runningRef = useRef(running);
  useEffect(() => {
    runningRef.current = running;
  }, [running]);
  // While the capture flow is open the picture stands still and the GPS and compass rest.
  const capturing = shot !== null;
  const sensing = running && !capturing;
  const capturingRef = useRef(capturing);
  useEffect(() => {
    capturingRef.current = capturing;
    const v = video.current;
    if (!v) return;
    if (capturing) v.pause();
    else if (v.srcObject) void v.play().catch(() => undefined);
  }, [capturing]);

  /* ───────────── the camera ───────────── */

  const openCamera = useCallback(() => {
    if (stream.current || asking.current) return;
    // No camera API at all (an old browser, a page not served securely): said after this call returns.
    if (!navigator.mediaDevices?.getUserMedia) return queueMicrotask(() => setPhase('nocamera'));
    asking.current = true;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(
      (s) => {
        asking.current = false;
        // Left or hidden while the phone was asking: let go at once.
        if (!runningRef.current || stream.current) return s.getTracks().forEach((tr) => tr.stop());
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
        setPhase('on');
      },
      (e: unknown) => {
        asking.current = false;
        setPhase(e instanceof DOMException && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'nocamera' : 'refused');
      },
    );
  }, []);

  /** The start card's button: camera and (iPhone) compass are asked for inside the tap itself. */
  const start = () => {
    wanted = true;
    void askCompass();
    setPhase('starting');
    openCamera();
  };

  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!running) return;
    if (phase === 'starting' || phase === 'on') openCamera();
    const el = video.current;
    return () => {
      stream.current?.getTracks().forEach((tr) => tr.stop());
      stream.current = null;
      if (el) el.srcObject = null;
      setPicture(false);
    };
    // phase changes from starting to on must not stop the camera it just opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, openCamera]);

  /* ───────────── position and compass (they stay here, but for the position a posted photo carries) ───────────── */

  // Posts: the newest position by the phone's clock, for the photo; and "Try again" after there was none.
  const [timed, read] = useReducer(withReading, NO_POSITION);
  const [tries, setTries] = useState(0);
  const limits = useRef(posts?.limits);
  useEffect(() => {
    limits.current = posts?.limits;
  }, [posts]);

  useEffect(() => {
    if (!sensing) return;
    const took = (at: Fix, timestamp: number) => {
      setFix(at);
      if (!limits.current) return;
      setTrouble(null);
      read({ reading: { lng: at.lngLat[0], lat: at.lngLat[1], accuracy: at.accuracy, timestamp }, now: Date.now(), limits: limits.current });
    };
    const sensors = new LiveSensors({ fix: took, trouble: setTrouble, heading: () => undefined });
    sensors.start();
    const absolute = 'ondeviceorientationabsolute' in window;
    const type = absolute ? 'deviceorientationabsolute' : 'deviceorientation';
    let last: Compass = { seen: false, accuracy: null };
    const onOrientation = (event: Event) => {
      const read = readCompass(event as DeviceOrientationEvent & OrientationLike);
      if (!read) return;
      heading.current = read.heading;
      const accuracy = read.accuracy;
      if (!last.seen || last.accuracy !== accuracy) setCompass((last = { seen: true, accuracy }));
    };
    window.addEventListener(type, onOrientation);
    const timer = window.setTimeout(() => setWaited(true), COMPASS_WAIT_MS);
    return () => {
      sensors.stop();
      window.removeEventListener(type, onOrientation);
      window.clearTimeout(timer);
    };
  }, [sensing, tries]);

  const lngLat = fix?.lngLat;
  // Tiles and the union are looked up again only when the phone has moved a little (rounded to ~100 m).
  const cell = lngLat ? `${lngLat[0].toFixed(3)},${lngLat[1].toFixed(3)}` : null;
  useEffect(() => {
    if (!cell || !lngLat) return;
    let gone = false;
    for (const [x, y] of tileBlock(lngLat)) {
      const key = `${x}/${y}`;
      loadTile(x, y, version).then(
        (tile) => !gone && setTiles((all) => (all[key] === tile ? all : { ...all, [key]: tile })),
        () => !gone && setFailed(true),
      );
    }
    area.find(lngLat).then(
      (a) => !gone && setPlace(a.kind === 'found' ? a.area : null),
      () => undefined,
    );
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cell, version]);

  const near = useMemo(() => (lngLat ? worksNear(lngLat, Object.values(tiles).flatMap((tile) => tile.works)).slice(0, 30) : []), [lngLat, tiles]);
  /** Every square around has answered. Before that nothing is said of works that are not there: on a slow connection it takes seconds. */
  const looked = useMemo(() => lngLat !== undefined && tileBlock(lngLat).every(([x, y]) => tiles[`${x}/${y}`]), [lngLat, tiles]);
  const noWorks = near.length > 0 || !fix ? null : looked ? t('camera.none') : failed ? t('camera.loadFailed') : null;
  const placeCounts = useMemo(() => (place ? Object.values(tiles).flatMap((tile) => tile.areas).find((a) => a.id === place.placeId) : undefined), [place, tiles]);
  const reason = listReason({ seen: compass.seen || !waited, accuracy: compass.accuracy }, fix?.accuracy ?? null);
  const floating = phase === 'on' && !chosenList && reason === null;
  const nearRef = useRef<Near[]>(near);
  useEffect(() => {
    nearRef.current = near;
  }, [near]);

  /* ───────────── the frame loop: cards follow the heading (low-pass), written straight to the DOM ───────────── */

  useEffect(() => {
    if (!floating || !shown || capturing || held) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let smooth: number | null = null;
    let then = performance.now();
    let frame = 0;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const el = root.current;
      const target = heading.current;
      if (!el || target === null) return;
      smooth = smooth === null ? target : easeAngle(smooth, target, approach(now - then, reduced ? 60 : 180));
      then = now;
      const box = el.getBoundingClientRect();
      const v = video.current;
      const trayTop = el.querySelector<HTMLElement>('[data-camera-bottom]')?.getBoundingClientRect().top ?? box.bottom;
      const layout = layoutCards(
        nearRef.current,
        smooth,
        { width: box.width, height: box.height, fov: visibleFov(v?.videoWidth ?? 0, v?.videoHeight ?? 0, box.width, box.height), cardW, cardH: CARD_H, top: TOP_BAND, bottom: trayTop - box.top - 8 },
        { reduced },
      );
      const at = new Map(layout.placed.map((p) => [p.rid, p]));
      for (const card of el.querySelectorAll<HTMLElement>('[data-camera-card]')) {
        const p = at.get(card.dataset.cameraCard!);
        card.style.visibility = p ? 'visible' : 'hidden';
        if (!p) continue;
        card.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${p.scale.toFixed(3)})`;
        card.dataset.rel = p.rel.toFixed(1);
        const arrow = card.querySelector<HTMLElement>('[data-arrow]');
        if (arrow) arrow.style.transform = `rotate(${p.rel.toFixed(0)}deg)`;
      }
      for (const side of ['left', 'right'] as const) {
        const edge = el.querySelector<HTMLElement>(`[data-camera-edge="${side}"]`);
        const n = layout[side];
        if (!edge || edge.dataset.n === String(n)) continue;
        edge.dataset.n = String(n);
        edge.hidden = n === 0;
        edge.textContent = n ? t(side === 'left' ? 'camera.edge.left' : 'camera.edge.right', { n }) : '';
        edge.setAttribute('aria-label', n ? t(side === 'left' ? 'camera.edge.leftLabel' : 'camera.edge.rightLabel', { n }) : '');
      }
      // In view but with no card (no room, or past six): counted, and a tap shows them in the list.
      const here = el.querySelector<HTMLElement>('[data-camera-edge="here"]');
      if (here && here.dataset.n !== String(layout.hidden)) {
        const n = layout.hidden;
        here.dataset.n = String(n);
        here.hidden = n === 0;
        here.textContent = n ? t('camera.edge.here', { n }) : '';
        here.setAttribute('aria-label', n ? t('camera.edge.hereLabel', { n }) : '');
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [floating, shown, capturing, held, t, cardW]);

  /* ───────────── what is drawn ───────────── */

  const queue = near.map((n) => n.work.rid);
  const open = (rid: string) => (event: React.MouseEvent) => {
    if (!openStory || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    openStory(rid, queue);
  };
  // Not on a rough position (X2 check): "the nearest within 300 m" of a fix off by hundreds of metres may be another work.
  const shutterWork = reason !== 'gps' && near[0] && near[0].metres <= SHUTTER_M ? near[0].work : null;
  // Why the flow will ask which work it is: a hint on the shutter, never a reason to refuse the photo.
  const shutterHint = shutterWork || !fix ? null : !shotFix(fix) ? t('camera.shutter.rough') : looked ? t('camera.shutter.none') : null;

  /* ───────────── the shutter: a still of the video, then the capture flow over the camera ───────────── */

  const takePhoto = async () => {
    const v = video.current;
    if (!v || taking || shot) return;
    setTaking(true);
    try {
      const photo = await grabFrame(v);
      if (!photo) return;
      // The still is what was on the screen: stop the picture there while the flow loads.
      v.pause();
      const given = shotFix(fix);
      try {
        const at: [number, number] | null = given ? [given.lng, given.lat] : null;
        const [{ CaptureFlow }, words, near, roads] = await Promise.all([
          import('@/components/capture/CaptureFlow'),
          flowWords(lang),
          // The same nine zoom-12 tiles as the flow's own fetch (tile numbers only); it retries if this fails.
          // Neither on a rough position: `given` is null then.
          at ? import('@/components/capture/near').then(({ nearWorks }) => nearWorks(at)).catch(() => null) : null,
          // A road route of its own: when it fails the works list still comes.
          at ? import('@/components/capture/near').then(({ nearRoads }) => nearRoads(at)).catch(() => null) : null,
        ]);
        setShot({ id: ++shots.current, photo, fix: given, near, roads, prefer: given ? (shutterWork?.rid ?? null) : null, Flow: CaptureFlow, words });
      } catch {
        // The flow could not be loaded (offline): back to the live camera.
        if (v.srcObject) void v.play().catch(() => undefined);
      }
    } finally {
      setTaking(false);
    }
  };

  const backToCamera = () => {
    setShot(null);
    queueMicrotask(() => shutter.current?.focus());
  };
  const roughBy = fix ? (metresText(fix.accuracy, t) ?? '') : '';
  const reasonText =
    reason === 'gps' ? t('camera.reason.gps', { distance: roughBy }) : reason === 'poorCompass' ? t('camera.reason.poorCompass') : reason === 'compass' ? t('camera.reason.compass') : null;
  const placeTier = place && isPlaceTier(place.tier) ? place.tier : 'union';
  const showVideo = phase === 'starting' || phase === 'on';

  const cardBody = (n: Near, floatingCard: boolean) => {
    const w = n.work;
    const Icon = WORK_TYPE_ICONS[w.wt];
    const headline = n.line && n.metres <= THIS_ROAD_M ? t('camera.card.thisRoad') : headlineOf(w, lang);
    const money = w.v ? formatTaka(w.v, lang) : null;
    const distance = distanceText(n.metres, t);
    const title = w.ti && w.ti !== headline ? w.ti : null;
    return (
      <a
        href={storyPath(w.rid)}
        onClick={open(w.rid)}
        aria-label={t('camera.card.open', { headline: title ? `${headline} — ${title}` : headline, distance })}
        className="relative flex h-full flex-col justify-between overflow-hidden rounded-card py-2 pr-2.5 pl-3.5 text-fg no-underline"
        style={{ background: 'color-mix(in srgb, var(--surface) 94%, transparent)', boxShadow: 'var(--float-shadow)' }}
      >
        <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: stageVar(w.st) }} />
        <span className="flex min-w-0 items-center gap-2">
          {/* The pin's own mark: the type glyph in its stage circle, a dashed ring when matched, not typed. */}
          <span
            aria-hidden
            className="flex size-7 flex-none items-center justify-center rounded-full"
            style={{ backgroundColor: stageVar(w.st), color: 'var(--surface)', outline: `2px ${w.bs === 'typed' ? 'solid' : 'dashed'} var(--surface)`, outlineOffset: '-2px' }}
          >
            <Icon className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-small font-semibold">{headline}</span>
            {title && <span className="block truncate text-caption text-muted">{title}</span>}
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-caption">
          {money && <span className="font-semibold whitespace-nowrap">{money}</span>}
          <StageChip stage={w.st} lang={lang} size="sm" className="h-6" />
        </span>
        <span className="flex items-center gap-1 text-caption text-muted">
          {floatingCard && (
            <span data-arrow className="inline-flex text-fg" aria-hidden>
              <ArrowUp className="size-3.5" />
            </span>
          )}
          <span className="font-medium text-fg" data-testid="camera-distance">
            {distance}
          </span>
          {w.d && <span className="ml-auto truncate whitespace-nowrap">{formatMonthYear(w.d, lang)}</span>}
        </span>
      </a>
    );
  };

  const surface = 'border border-line bg-surface text-fg shadow-[var(--float-shadow)]';
  const round = `pressable flex size-11 items-center justify-center rounded-full ${surface}`;
  const named = place ? placeName({ tier: placeTier, nameBn: place.nameBn, nameEn: place.nameEn }, lang, 'in') : '';

  const toMap = (
    <button type="button" onClick={onMap ?? onList} aria-label={t('camera.control.map')} className={round} data-testid="camera-map">
      <MapIcon aria-hidden className="size-5" />
    </button>
  );
  const cardsOrList =
    phase === 'on' && reason === null ? (
      <button
        type="button"
        onClick={() => setChosenList((v) => !v)}
        aria-label={t(chosenList ? 'camera.control.cards' : 'camera.control.list')}
        aria-pressed={chosenList}
        className={round}
        data-testid="camera-toggle"
      >
        {chosenList ? <Camera aria-hidden className="size-5" /> : <List aria-hidden className="size-5" />}
      </button>
    ) : (
      <span className="size-11" />
    );

  return (
    <div ref={root} className="relative h-full w-full overflow-hidden" style={{ background: showVideo ? '#000' : 'var(--bg)' }} data-testid="camera-pane" data-phase={phase} data-active={active || undefined} data-running={running || undefined} data-floating={floating || undefined}>
      {/* The picture is only shown, never animated; the shutter's still leaves only on "পাঠান". */}
      <video ref={video} hidden={!showVideo} muted playsInline autoPlay aria-hidden onPlay={(e) => capturingRef.current && e.currentTarget.pause()} onLoadedData={() => setPicture(true)} className="absolute inset-0 h-full w-full object-cover" data-testid="camera-video" />

      {phase === 'start' ? (
        <div className="dm-pane-scroll flex justify-center px-4">
          {/* In the middle by its own margins, which give way: `items-center` would cut its top off where it is taller than the screen, and nobody can scroll there. */}
          <div className="my-auto flex max-w-[24rem] flex-col items-center gap-3 rounded-card border border-line bg-surface px-6 py-8 text-center" data-testid="camera-start">
            <h2 className="text-title font-semibold text-fg">{t('camera.start.title')}</h2>
            <p className="text-body text-muted">{t('camera.start.body')}</p>
            {posts ? (
              <>
                <ul className="flex flex-col gap-2 text-left text-small text-fg" data-testid="camera-start-rules">
                  {([[MapPin, 'rule'], [Eye, 'sent'], [Camera, 'live']] as const).map(([Icon, line]) => (
                    <li key={line} className="flex gap-2">
                      <Icon aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
                      <span>{t(`camera.start.${line}`)}</span>
                    </li>
                  ))}
                </ul>
                <CameraReturnLazy posts={posts} onJoined={() => root.current?.querySelector<HTMLElement>('[data-testid="camera-start-button"]')?.focus()} />
              </>
            ) : (
              <p className="text-small text-muted">{t('camera.start.private')}</p>
            )}
            <Button onClick={start} className="mt-2 px-6" data-testid="camera-start-button">
              {t('camera.start.button')}
            </Button>
            <Button variant="ghost" onClick={onList} icon={<List aria-hidden className="size-5" />} data-testid="camera-list">
              {t('camera.start.list')}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Floating cards (P1/P2 only), placed by the frame loop under the top band and above the tray. */}
          {floating && (
            <div className="absolute inset-0" data-testid="camera-cards">
              {near.map((n) => (
                <div key={n.work.rid} data-camera-card={n.work.rid} data-testid="camera-card" className="absolute top-0 left-0 origin-top-left" style={{ width: cardW, height: CARD_H, visibility: 'hidden' }}>
                  {cardBody(n, true)}
                </div>
              ))}
            </div>
          )}

          <div className="pointer-events-none absolute inset-0 flex flex-col">
            {/* Top band: the works out of view at each edge, why "about", the calibration hint. */}
            <div className="pointer-events-auto flex min-h-[4.25rem] flex-none items-start gap-2 p-3">
              {compassPoor(compass.accuracy) && !calibrated && (
                <div role="status" className={`flex max-w-[12rem] items-start gap-2 rounded-card p-2.5 text-caption ${surface}`} data-testid="camera-calibrate">
                  {/* A still figure of eight: never animated. */}
                  <svg aria-hidden viewBox="0 0 40 24" className="h-6 w-10 flex-none text-accent">
                    <path d="M20 12c-4-6-14-6-14 0s10 6 14 0 14-6 14 0-10 6-14 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t('camera.calibrate.title')}</span>
                    {t('camera.calibrate.body')}
                  </span>
                  <button type="button" onClick={() => setCalibrated(true)} aria-label={t('camera.calibrate.close')} className="-m-1 flex size-8 flex-none items-center justify-center">
                    <X aria-hidden className="size-4" />
                  </button>
                </div>
              )}
              <button type="button" onClick={() => setHelp(true)} className={`pressable ml-auto min-h-11 flex-none rounded-full px-4 text-small font-medium ${surface}`} data-testid="camera-help">
                <CircleHelp aria-hidden className="mr-1.5 inline size-4 align-[-3px]" />
                {t('camera.help.button')}
              </button>
            </div>
            {floating && (
              <div className="flex flex-none justify-between px-3">
                <span data-camera-edge="left" hidden className={`rounded-full px-3 py-1.5 text-small font-semibold ${surface}`} data-testid="camera-edge-left" />
                <button
                  type="button"
                  data-camera-edge="here"
                  hidden
                  onClick={() => setChosenList(true)}
                  className={`pressable pointer-events-auto mx-auto min-h-9 rounded-full px-3 py-1.5 text-small font-semibold ${surface}`}
                  data-testid="camera-edge-here"
                />
                <span data-camera-edge="right" hidden className={`ml-auto rounded-full px-3 py-1.5 text-small font-semibold ${surface}`} data-testid="camera-edge-right" />
              </div>
            )}

            <div className="pointer-events-none relative min-h-0 flex-1 [&>*]:pointer-events-auto">
              {phase === 'starting' && (
                <p role="status" className={`absolute inset-x-0 top-1/3 mx-auto w-fit rounded-full px-4 py-2 text-small ${surface}`}>
                  {t('camera.start.starting')}
                </p>
              )}
              {floating && noWorks && (
                <p className={`absolute inset-x-3 top-1/3 rounded-card p-3 text-center text-small ${surface}`} data-testid="camera-no-works">
                  {noWorks}
                </p>
              )}

              {/* The list: no camera, poor sensors, or chosen. Distances only, nearest first. */}
              {!floating && phase !== 'starting' && (
                <div className="dm-pane-scroll px-3 pb-2" data-testid="camera-works-list">
                  <div className={`rounded-card p-3 ${surface}`}>
                    {(phase === 'refused' || phase === 'nocamera') && (
                      <div className="mb-3" data-testid="camera-refused">
                        <h2 className="text-body font-semibold">{t(phase === 'refused' ? 'camera.refused.title' : 'camera.nocamera.title')}</h2>
                        <p className="text-small text-muted">{t(posts && insideAnotherApp() ? 'camera.refused.otherApp' : phase === 'refused' ? 'camera.refused.body' : 'camera.nocamera.body')}</p>
                      </div>
                    )}
                    {phase === 'on' && !chosenList && reasonText && (
                      <p className="mb-2 text-small font-medium" data-testid="camera-reason" data-reason={reason}>
                        {reasonText}
                      </p>
                    )}
                    {reason === 'compass' && phase === 'on' && typeof (globalThis as { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent?.requestPermission === 'function' && (
                      <button type="button" onClick={() => void askCompass()} className="pressable mb-2 min-h-11 rounded-full border border-line px-4 text-small font-medium">
                        {t('camera.compass.ask')}
                      </button>
                    )}
                    <h2 className="text-small font-semibold text-muted">{t('camera.list.title')}</h2>
                    {trouble ? (
                      <p className="mt-1 text-small">{t(trouble === 'denied' ? 'camera.position.denied' : 'camera.position.unavailable')}</p>
                    ) : !fix ? (
                      <p className="mt-1 text-small text-muted">{t('camera.locating')}</p>
                    ) : near.length === 0 ? (
                      <p className="mt-1 text-small text-muted" data-testid="camera-no-works">
                        {noWorks}
                      </p>
                    ) : (
                      <ul className="mt-2 flex flex-col gap-2">
                        {near.map((n) => (
                          <li key={n.work.rid} style={{ height: CARD_H }} data-testid="camera-list-item" data-record-id={n.work.rid}>
                            {cardBody(n, false)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom: the tray (P3-P6 are counted here, never placed), then the controls. */}
            <div data-camera-bottom className="pointer-events-auto flex flex-none flex-col gap-2 px-3 pt-2 pb-3">
              {place && placeCounts && (
                <div className={`flex items-center gap-2 rounded-card p-2.5 pl-3.5 ${surface}`} data-testid="camera-tray">
                  <p className="min-w-0 flex-1 text-small">{placeCounts.nx > 0 ? t('camera.tray', { place: named, n: placeCounts.nx }) : t('camera.tray.none', { place: named })}</p>
                  <button
                    type="button"
                    onClick={() => (onPlace ? onPlace({ placeId: place.placeId, tier: placeTier, nameBn: place.nameBn, nameEn: place.nameEn, bbox: place.bbox }) : onList())}
                    className="pressable min-h-11 flex-none rounded-full border border-line px-4 text-small font-medium"
                    data-testid="camera-tray-list"
                  >
                    {t('camera.tray.list')}
                  </button>
                </div>
              )}
              {posts ? (
                <PostShutterLazy
                  posts={posts}
                  on={phase === 'on' && running && picture}
                  video={video}
                  position={timed.position}
                  trouble={trouble}
                  label={shutterWork ? t('camera.shutter', { headline: headlineOf(shutterWork, lang) }) : t('camera.shutter.take')}
                  hint={shutterHint}
                  before={toMap}
                  after={cardsOrList}
                  onHold={setHeld}
                  onAgain={() => {
                    setTrouble(null);
                    setTries((n) => n + 1);
                  }}
                />
              ) : (
                <div className="flex items-center justify-between">
                  {toMap}
                  {/* The one primary action: a still of the video, then the capture flow (usable whenever the video plays). */}
                  <button
                    ref={shutter}
                    type="button"
                    onClick={() => void takePhoto()}
                    disabled={phase !== 'on'}
                    aria-label={shutterWork ? t('camera.shutter', { headline: headlineOf(shutterWork, lang) }) : t('camera.shutter.take')}
                    aria-describedby={shutterHint ? hintId : undefined}
                    aria-busy={taking || undefined}
                    title={shutterHint ?? undefined}
                    className="pressable flex size-16 items-center justify-center rounded-full border-4 border-white bg-black/70 shadow-[var(--float-shadow)] disabled:border-white/60 disabled:bg-black/50"
                    data-testid="camera-shutter"
                    data-record-id={shutterWork?.rid}
                  >
                    <span className={`size-11 rounded-full ${phase === 'on' ? 'bg-white' : 'bg-white/40'}`} />
                    {shutterHint && (
                      <span id={hintId} className="sr-only" data-testid="camera-shutter-hint">
                        {shutterHint}
                      </span>
                    )}
                  </button>
                  {cardsOrList}
                </div>
              )}
            </div>
          </div>

          {shot && (
            <div role="dialog" aria-modal="true" aria-label={t('camera.capture.title')} className="absolute inset-0 z-40 overflow-y-auto bg-bg px-4 pt-3" data-testid="camera-capture">
              <I18nProvider lang={lang} messages={shot.words}>
                <shot.Flow key={shot.id} photo={shot.photo} fix={shot.fix} near={shot.near} roads={shot.roads} prefer={shot.prefer} onClose={backToCamera} />
              </I18nProvider>
            </div>
          )}

          {help && (
            <div role="dialog" aria-modal="true" aria-labelledby="camera-help-h" className="absolute inset-0 z-30 flex items-end bg-black/40 p-3" data-testid="camera-help-dialog">
              <div className={`max-h-full w-full overflow-y-auto rounded-card p-4 ${surface}`}>
                <h2 id="camera-help-h" className="text-title font-semibold">
                  {t('camera.help.title')}
                </h2>
                <p className="mt-2 text-small">{t('camera.help.gps')}</p>
                <p className="mt-2 text-small">{t('camera.help.shown')}</p>
                <p className="mt-2 text-small">{t(posts ? 'camera.help.posts' : 'camera.help.private')}</p>
                <Button autoFocus onClick={() => setHelp(false)} className="mt-4 w-full" data-testid="camera-help-close">
                  {t('camera.help.close')}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
