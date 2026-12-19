// The live map's moving parts (docs/DESIGN.md "Live map"): the phone's fixes and compass in, a dot
// with its accuracy halo and heading cone out, and — while following — a camera that keeps the dot
// low on the screen, easing to each fix and, when turning with the visitor, turning the short way
// round. A requestAnimationFrame loop runs only while something is still moving. MapLibre 6 has no
// heading option, so the dot and the cone are one Marker turned with the map.
//
// Nothing here sends the position anywhere: the union is found from the outline files on the phone
// (./area.ts) and the counts are read from the tiles the map already has.

import { Marker, type Map as MapLibreMap } from 'maplibre-gl';
import type { MapController, MapPadding } from '@/lib/map/controller';
import { SOURCES } from '@/lib/map/data-layers';
import type { NearPlace } from '@/lib/map/nearme';
import { decodeBBox, PLACE_PROPS, SOURCE_LAYER, WORK_PROPS } from '@/lib/map/tile-schema';
import type { Theme } from '@/lib/theme';
import { AreaFinder, type AreaAnswer, type Found } from './area';
import { CrossingTracker } from './crossing';
import {
  approach,
  circlePx,
  compassMoved,
  compassPoor,
  coneWidth,
  dotY,
  metresPerPixel,
  easeAngle,
  easePoint,
  followCentre,
  glideCentre,
  metresBetween,
  nearestOnLine,
  shortestTurn,
  turnTowards,
  type LngLat,
} from './geo-math';
import css from './live.module.css';
import { LiveSensors, type CompassReading, type Fix, type SensorTrouble } from './sensors';
import { setLiveAllowed } from './permissions';
import type { LiveHow, LiveState, LiveTrouble } from './start';
import { isKeyboardPan } from './keys';

/** Where following starts when the map is further out than FOLLOW_MIN_ZOOM: streets and pins readable. */
export const FOLLOW_ZOOM = 15;
const FOLLOW_MIN_ZOOM = 13;
/** Time constants of the easing (ms): the dot catches up with a fix in about a second. */
const POSITION_TAU = 280;
const HEADING_TAU = 160;
const BEARING_TAU = 220;
/** The glide onto the visitor when following starts or comes back: done in well under a second. */
const GLIDE_TAU = 160;
/** A pin or road this close pulses once (DESIGN "Nearby exact sites"). */
export const NEAR_M = 300;
const NEAR_EVERY_MS = 2000;
const MAX_PULSES = 4;
/** Worse than this, the dot is a hollow ring and the words say the position is rough. */
export const ROUGH_M = 100;
const CONE_PX = 56;
const DOT_PX = 22;

export interface AreaCounts {
  /** The works the place's chip counts (the map's own number, with the map's filters). */
  works: number;
  /** Of them, the works with a site still to find: no exact site, not a purchase (DESIGN "Find it"). */
  unknown: number;
}

export interface FollowEvents {
  state(state: LiveState): void;
  /** The first fix, found on the phone: the map route selects the place (as "near me" did). */
  found(found: Found, how: LiveHow): void;
  trouble(kind: LiveTrouble): void;
  /** A boundary crossed, by the rules of ./crossing.ts. */
  crossing(crossing: { area: NearPlace; probably: boolean; first: boolean }): void;
  /**
   * The union (or pourashava, city corporation) the phone is taken to be in. `sure`: the accuracy
   * circle was inside it when it was taken (the notice then says "now", not "probably").
   */
  area(area: NearPlace | null, upazilaId: string | null, sure: boolean): void;
  /** The places' tiles changed: counts may be readable now. */
  tiles(): void;
  /** Rough position: the accuracy in metres when worse than ROUGH_M, else null. */
  rough(accuracy: number | null): void;
  compassPoor(poor: boolean): void;
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The SVG of the cone: a wedge `width` degrees wide, apex at the bottom middle, fading outwards. */
function conePath(width: number): { w: number; d: string } {
  const a = ((width / 2) * Math.PI) / 180;
  const w = Math.ceil(2 * CONE_PX * Math.sin(a));
  const c = w / 2;
  const x = CONE_PX * Math.sin(a);
  const y = CONE_PX - CONE_PX * Math.cos(a);
  return { w, d: `M${c} ${CONE_PX}L${c - x} ${y}A${CONE_PX} ${CONE_PX} 0 0 1 ${c + x} ${y}Z` };
}

const SVG = 'http://www.w3.org/2000/svg';

export class LiveFollow {
  private state: LiveState = 'off';
  private how: LiveHow = 'tap';
  private readonly sensors: LiveSensors;
  private readonly finder = new AreaFinder();
  private readonly tracker = new CrossingTracker();
  private readonly places = new Map<string, NearPlace>();
  private area: NearPlace | null = null;
  /** The upazila each place found was in (for the near-me card on the upazila's sheet). */
  private readonly upazilaOf = new Map<string, string>();

  private target: Fix | null = null;
  private shown: LngLat | null = null;
  private shownAccuracy = 0;
  private compass: CompassReading | null = null;
  private headingShown: number | null = null;
  private headingSeen = false;
  private poorCompass = false;
  private resumeHeading = false;

  private firstDone = false;
  private troubled = false;
  private looking = false;
  /** Gliding the camera onto the follow position (and zooming to `zoomTarget`, when set). */
  private gliding = false;
  private zoomTarget: number | null = null;
  private paused = false;
  private frame = 0;
  private last = 0;
  private nearAt = -Infinity;
  private nearTimer: number | null = null;
  private readonly nearSeen = new Set<string>();
  private readonly pulses = new Set<Marker>();

  private coverAt = -Infinity;
  private remeasureTimer: number | null = null;
  private coverTop: number | null = null;
  /** The foot of the cards over the top of the map in the dot's column (live-notice, hints), or null. */
  private cardsFoot: number | null = null;
  /** Where the dot stands on the screen (px from the map's top), eased to where it should. */
  private dotYShown: number | null = null;
  private marker: Marker | null = null;
  private parts: { root: HTMLDivElement; halo: HTMLDivElement; cone: SVGSVGElement; path: SVGPathElement; dot: HTMLDivElement; width: number } | null = null;
  private readonly offMap: (() => void)[] = [];
  private destroyed = false;

  constructor(
    private readonly controller: MapController,
    private padding: MapPadding,
    private theme: Theme,
    private readonly on: FollowEvents,
  ) {
    this.sensors = new LiveSensors({
      fix: (fix) => this.onFix(fix),
      trouble: (kind) => this.onTrouble(kind),
      heading: (reading) => this.onHeading(reading),
    });
    const map = this.map;
    const listen = <T>(type: string, fn: (e: T) => void) => {
      map.on(type as never, fn as never);
      this.offMap.push(() => map.off(type as never, fn as never));
    };
    // A drag is the visitor taking the map: following stops ("Back to me" brings it back). Two
    // fingers are a pinch: MapLibre's touch pan starts a drag as soon as the point between them
    // moves, which it always does a little with real fingers, so they wait like a zoom does.
    listen<{ originalEvent?: Event }>('dragstart', (e) => {
      if (!e.originalEvent || !this.isFollowing()) return;
      if (((e.originalEvent as TouchEvent).touches?.length ?? 0) > 1) this.paused = true;
      else this.release();
    });
    // The arrow keys are a drag by keyboard: following stops (./keys.ts).
    listen<{ originalEvent?: Event }>('movestart', (e) => {
      if (this.isFollowing() && isKeyboardPan(e.originalEvent)) this.release();
    });
    // A pinch or the wheel keeps following: the camera waits for the gesture to end, then comes back.
    listen<{ originalEvent?: Event }>('zoomstart', (e) => {
      if (e.originalEvent && this.isFollowing()) this.paused = true;
    });
    // Over when nothing is still at work: one finger can stay down after a pinch, and a pinch's
    // drag and zoom end one after the other.
    const gestureOver = () => {
      if (!this.paused || map.dragPan.isActive() || map.touchZoomRotate.isActive() || map.scrollZoom.isActive()) return;
      this.paused = false;
      if (this.isFollowing()) this.easeIn(false);
    };
    listen('zoomend', gestureOver);
    listen('dragend', gestureOver);
    listen('zoom', () => this.draw());
    // After a drag on a turned map, it turns back to north: everywhere else the map is north-up.
    listen<{ originalEvent?: Event }>('dragend', () => {
      if (this.state === 'free' && map.getBearing() !== 0) map.easeTo({ bearing: 0, duration: reducedMotion() ? 0 : 300 });
    });
    listen<{ sourceId?: string; isSourceLoaded?: boolean }>('sourcedata', (e) => {
      if (e.sourceId === SOURCES.places && e.isSourceLoaded) this.on.tiles();
      // A phone standing still sends no new fix: the pins that arrive with the tiles are looked at too.
      if (e.sourceId === SOURCES.works && e.isSourceLoaded) this.checkNear();
    });
  }

  /** Whether the press that started it has had its answer (a first fix, or trouble). */
  get answered(): boolean {
    return this.firstDone || this.troubled;
  }

  private get map(): MapLibreMap {
    return this.controller.getMap();
  }

  private isFollowing(): boolean {
    return this.state === 'following' || this.state === 'heading';
  }

  private setState(state: LiveState): void {
    if (state === this.state) return;
    const following = state === 'following' || state === 'heading';
    if (following !== this.isFollowing()) this.zoomAroundCentre(following);
    this.state = state;
    this.on.state(state);
  }

  /** While following, a pinch or the wheel zooms about the middle, so the dot does not slide away. */
  private zoomAroundCentre(on: boolean): void {
    const map = this.map;
    map.scrollZoom.disable();
    map.scrollZoom.enable(on ? { around: 'center' } : undefined);
    map.touchZoomRotate.enable(on ? { around: 'center' } : undefined);
    map.touchZoomRotate.disableRotation();
  }

  /* ───────────── what the buttons do ───────────── */

  /** The round button: off → following → turning with you (where there is a compass) → off. */
  tap(compass: Promise<boolean> | null): void {
    switch (this.state) {
      case 'off':
        this.start('tap', compass);
        break;
      case 'following':
        if (this.headingSeen) {
          this.setState('heading');
          this.kick();
        } else if (compass) this.headingAfterAsking(compass);
        else this.stop();
        break;
      case 'heading':
        this.stop();
        break;
      case 'free':
        this.resume();
        break;
      default:
        break;
    }
  }

  /** "Near me" anywhere else, or a later visit on a device that allowed location: start (or come back). */
  start(how: LiveHow, compass: Promise<boolean> | null): void {
    if (this.state === 'free') return this.resume();
    if (this.state !== 'off') return;
    this.how = how;
    this.firstDone = false;
    this.troubled = false;
    this.setState('locating');
    this.finder.prefetch();
    if (how !== 'auto') {
      this.sensors.start();
      this.listenCompass(compass);
      return;
    }
    // By itself only where the browser says the visitor already allowed it: never a prompt on page load.
    const permissions = typeof navigator !== 'undefined' ? navigator.permissions : undefined;
    if (!permissions?.query) {
      this.stop();
      this.fail('quiet');
      return;
    }
    permissions.query({ name: 'geolocation' }).then(
      (status) => {
        if (this.destroyed || this.state !== 'locating') return;
        if (status.state === 'granted') {
          this.sensors.start();
          this.listenCompass(compass);
          return;
        }
        if (status.state === 'denied') setLiveAllowed(false);
        this.stop();
        this.fail('quiet');
      },
      () => {
        if (this.destroyed || this.state !== 'locating') return;
        this.stop();
        this.fail('quiet');
      },
    );
  }

  /**
   * An iPhone on a visit that started by itself has not been asked for the compass yet (only a press
   * may ask): this press asks, and turns with the visitor if a reading comes within a second.
   * Refused, or no compass after all: following stops, as it does where there is none.
   */
  private headingAfterAsking(compass: Promise<boolean>): void {
    void compass.then((ok) => {
      if (this.state !== 'following') return;
      if (!ok) return this.stop();
      this.sensors.compass(true);
      window.setTimeout(() => {
        if (this.state !== 'following') return;
        if (this.headingSeen) {
          this.setState('heading');
          this.kick();
        } else this.stop();
      }, 1000);
    });
  }

  private listenCompass(compass: Promise<boolean> | null): void {
    if (!compass) {
      this.sensors.compass(true);
      return;
    }
    void compass.then((ok) => {
      if (ok && this.sensors.active) this.sensors.compass(true);
    });
  }

  /** "Back to me": following again, turning again if it was. */
  resume(): void {
    if (this.state !== 'free' || !this.target) return;
    this.setState(this.resumeHeading && this.headingSeen ? 'heading' : 'following');
    this.easeIn(false);
  }

  /** Something else moves the camera (a place chosen, the browser's Back): following lets go. */
  release(): void {
    if (!this.isFollowing()) return;
    this.resumeHeading = this.state === 'heading';
    this.gliding = false;
    this.zoomTarget = null;
    this.setState('free');
    // The next camera move starts from a north-up map.
    if (this.map.getBearing() !== 0) this.map.jumpTo({ bearing: 0 });
  }

  stop(): void {
    const wasTurned = this.map.getBearing() !== 0;
    this.sensors.stop();
    this.tracker.reset();
    this.target = null;
    this.shown = null;
    this.compass = null;
    this.headingShown = null;
    this.firstDone = false;
    this.looking = false;
    this.gliding = false;
    this.zoomTarget = null;
    this.paused = false;
    this.dotYShown = null;
    this.cancelFrame();
    this.marker?.remove();
    this.marker = null;
    this.parts = null;
    this.setState('off');
    this.setArea(null, false);
    this.on.rough(null);
    this.setPoor(false);
    if (wasTurned) this.map.easeTo({ bearing: 0, duration: reducedMotion() ? 0 : 300 });
  }

  setPadding(padding: MapPadding): void {
    this.padding = padding;
    this.overlaysMoved();
  }

  /**
   * Something over the map came, went or moved (the legend with the sheet, a card under the search
   * pill): where the dot can stand is measured again now and once it has arrived (300 ms slides).
   */
  overlaysMoved(): void {
    this.remeasure();
    if (this.remeasureTimer !== null) window.clearTimeout(this.remeasureTimer);
    this.remeasureTimer = window.setTimeout(() => {
      this.remeasureTimer = null;
      this.remeasure();
    }, 350);
  }

  private remeasure(): void {
    this.coverAt = -Infinity;
    this.kick();
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    if (this.parts) this.parts.root.style.setProperty('--ring', theme === 'dark' ? 'var(--bg)' : 'var(--surface)');
  }

  destroy(): void {
    if (this.destroyed) return;
    this.stop();
    this.destroyed = true;
    for (const off of this.offMap) off();
    for (const pulse of this.pulses) pulse.remove();
    this.pulses.clear();
    if (this.nearTimer !== null) window.clearTimeout(this.nearTimer);
    if (this.remeasureTimer !== null) window.clearTimeout(this.remeasureTimer);
  }

  /** The numbers the map's own tiles hold for a place (union tier), or null until its tile is here. */
  counts(placeId: string): AreaCounts | null {
    if (!this.map.getSource(SOURCES.places)) return null;
    const found = this.map.querySourceFeatures(SOURCES.places, { sourceLayer: SOURCE_LAYER.places, filter: ['==', ['get', PLACE_PROPS.id], placeId] });
    for (const f of found) {
      const works = f.properties?.[PLACE_PROPS.works];
      const unknown = f.properties?.[PLACE_PROPS.siteUnknown];
      if (typeof works === 'number' && typeof unknown === 'number') return { works, unknown };
    }
    return null;
  }

  /**
   * Where the phone is and the union-tier places the map's tiles hold, with their "Find it" counts:
   * the Find it list (src/components/capture/FindIt.tsx) picks the places to ask for from these, on
   * the phone. Null before the first fix or the place tiles.
   */
  findItContext(): { at: LngLat; places: { id: string; bbox: [number, number, number, number] | null; unknown: number }[] } | null {
    const at = this.target?.lngLat;
    if (!at || !this.map.getSource(SOURCES.places)) return null;
    const places = new Map<string, { id: string; bbox: [number, number, number, number] | null; unknown: number }>();
    for (const f of this.map.querySourceFeatures(SOURCES.places, { sourceLayer: SOURCE_LAYER.places })) {
      const id = f.properties?.[PLACE_PROPS.id];
      const unknown = f.properties?.[PLACE_PROPS.siteUnknown];
      if (typeof id !== 'string' || typeof unknown !== 'number' || places.has(id)) continue;
      places.set(id, { id, bbox: decodeBBox(f.properties?.[PLACE_PROPS.bbox]), unknown });
    }
    return { at: [at[0], at[1]], places: [...places.values()] };
  }

  /* ───────────── the sensors ───────────── */

  private onTrouble(kind: SensorTrouble): void {
    const auto = this.how === 'auto';
    this.stop();
    if (kind === 'denied') setLiveAllowed(false);
    // A visit that started following by itself falls back without a word (it never asks again).
    // No fix in time is not a refusal: the visitor is not told to allow what they allowed.
    this.fail(auto ? 'quiet' : kind);
  }

  private onHeading(reading: CompassReading): void {
    // Tremor of a tenth of a degree, sixty times a second, would redraw the map in every frame.
    if (!compassMoved(this.compass, reading)) return;
    this.compass = reading;
    this.headingSeen = true;
    this.setPoor(compassPoor(reading.accuracy));
    if (this.marker) this.kick();
  }

  private fail(kind: LiveTrouble): void {
    this.troubled = true;
    this.on.trouble(kind);
  }

  private setPoor(poor: boolean): void {
    if (poor === this.poorCompass) return;
    this.poorCompass = poor;
    this.on.compassPoor(poor);
  }

  private onFix(fix: Fix): void {
    this.target = fix;
    this.on.rough(fix.accuracy > ROUGH_M ? fix.accuracy : null);
    if (!this.firstDone) {
      if (!this.looking) this.first(fix);
      return;
    }
    this.kick();
    this.lookAround(fix);
    this.checkNear();
  }

  /** The first fix: where on the map, and which place the sheet shows (as "near me" did). */
  private first(fix: Fix): void {
    this.looking = true;
    this.finder.find(fix.lngLat, true).then(
      (answer) => {
        this.looking = false;
        if (this.destroyed || this.state !== 'locating') return;
        if (answer.kind === 'outside' || !answer.result) {
          const auto = this.how === 'auto';
          this.stop();
          this.fail(auto ? 'quiet' : 'outside');
          return;
        }
        this.firstDone = true;
        setLiveAllowed(true);
        this.on.found(answer.result, this.how);
        this.setState('following');
        this.ensureMarker();
        this.shown = this.target?.lngLat ?? fix.lngLat;
        this.shownAccuracy = this.target?.accuracy ?? fix.accuracy;
        this.easeIn(true);
        this.track(answer, fix);
        this.checkNear();
      },
      () => {
        this.looking = false;
        if (this.destroyed || this.state !== 'locating') return;
        const auto = this.how === 'auto';
        this.stop();
        this.fail(auto ? 'quiet' : 'failed');
      },
    );
  }

  /** Which place the phone is in now: a lookup on the phone, one at a time (a fix that comes meanwhile waits for the next). */
  private lookAround(fix: Fix): void {
    if (this.looking) return;
    this.looking = true;
    this.finder.find(fix.lngLat).then(
      (answer) => {
        this.looking = false;
        if (!this.destroyed && this.firstDone) this.track(answer, fix);
      },
      () => {
        // Offline in a district not yet read: the place stays as it was.
        this.looking = false;
      },
    );
  }

  private track(answer: AreaAnswer, fix: Fix): void {
    const area = answer.kind === 'found' ? answer.area : null;
    if (area && answer.kind === 'found') {
      this.places.set(area.placeId, area);
      this.upazilaOf.set(area.placeId, answer.upazilaId);
    }
    const crossing = this.tracker.update({ areaId: area?.placeId ?? null, inside: answer.kind === 'found' ? answer.inside : 0, accuracy: fix.accuracy, at: fix.at });
    const now = this.tracker.area;
    // Taken on this fix: as sure as the crossing's own words ("now" unless the circle reaches over the line).
    if (now !== (this.area?.placeId ?? null)) this.setArea(now ? (this.places.get(now) ?? null) : null, answer.kind === 'found' && fix.accuracy < answer.inside);
    if (!crossing) return;
    const place = this.places.get(crossing.areaId);
    // The first place after a tap is on the sheet already (the near-me card): said only on a visit that started by itself.
    if (place && (!crossing.first || this.how === 'auto')) this.on.crossing({ area: place, probably: crossing.probably, first: crossing.first });
  }

  private setArea(area: NearPlace | null, sure: boolean): void {
    if (area?.placeId === this.area?.placeId) return;
    this.area = area;
    this.on.area(area, area ? (this.upazilaOf.get(area.placeId) ?? null) : null, sure);
  }

  /** Pins and roads that have come within NEAR_M pulse once in this visit. */
  /** At most every NEAR_EVERY_MS; a call that comes sooner runs once that time is up. */
  private checkNear(): void {
    const wait = this.nearAt + NEAR_EVERY_MS - performance.now();
    if (wait > 0) {
      this.nearTimer ??= window.setTimeout(() => {
        this.nearTimer = null;
        if (!this.destroyed) this.checkNear();
      }, wait);
      return;
    }
    const here = this.target?.lngLat;
    if (!here || !this.firstDone || !this.map.getSource(SOURCES.works)) return;
    this.nearAt = performance.now();
    const features: ReturnType<MapLibreMap['querySourceFeatures']> = [
      ...this.map.querySourceFeatures(SOURCES.works, { sourceLayer: SOURCE_LAYER.pins }),
      ...this.map.querySourceFeatures(SOURCES.works, { sourceLayer: SOURCE_LAYER.roads }),
    ];
    let shown = 0;
    for (const f of features) {
      const id = f.properties?.[WORK_PROPS.recordId];
      if (typeof id !== 'string' || this.nearSeen.has(id)) continue;
      const near = nearestPoint(here, f.geometry);
      if (!near || near.metres > NEAR_M) continue;
      this.nearSeen.add(id);
      if (shown++ < MAX_PULSES) this.pulse(near.at);
    }
  }

  private pulse(at: LngLat): void {
    const point = document.createElement('div');
    point.className = css.point;
    const ring = document.createElement('div');
    const reduced = reducedMotion();
    ring.className = reduced ? `${css.pulse} ${css.steady}` : css.pulse;
    ring.dataset.testid = 'live-pulse';
    point.append(ring);
    const marker = new Marker({ element: point }).setLngLat(at).addTo(this.map);
    this.pulses.add(marker);
    window.setTimeout(
      () => {
        marker.remove();
        this.pulses.delete(marker);
      },
      reduced ? 2500 : 1300,
    );
  }

  /* ───────────── the dot and the camera ───────────── */

  private ensureMarker(): void {
    if (this.marker) return;
    const root = document.createElement('div');
    root.className = css.here;
    root.dataset.testid = 'live-here';
    root.setAttribute('aria-hidden', 'true');
    root.style.setProperty('--ring', this.theme === 'dark' ? 'var(--bg)' : 'var(--surface)');
    const halo = document.createElement('div');
    halo.className = css.halo;
    halo.dataset.testid = 'live-halo';
    const cone = document.createElementNS(SVG, 'svg');
    cone.setAttribute('class', css.cone);
    cone.dataset.testid = 'live-cone';
    cone.style.display = 'none';
    const defs = document.createElementNS(SVG, 'defs');
    const gradient = document.createElementNS(SVG, 'radialGradient');
    const gid = `dm-cone-${Math.random().toString(36).slice(2, 8)}`;
    gradient.id = gid;
    gradient.setAttribute('gradientUnits', 'userSpaceOnUse');
    gradient.setAttribute('r', String(CONE_PX));
    for (const [offset, opacity] of [
      ['0', '0.35'],
      ['1', '0'],
    ]) {
      const stop = document.createElementNS(SVG, 'stop');
      stop.setAttribute('offset', offset);
      stop.setAttribute('stop-color', 'var(--river)');
      stop.setAttribute('stop-opacity', opacity);
      gradient.append(stop);
    }
    defs.append(gradient);
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('fill', `url(#${gid})`);
    cone.append(defs, path);
    const dot = document.createElement('div');
    dot.className = css.dot;
    dot.dataset.testid = 'live-dot';
    root.append(halo, cone, dot);
    this.parts = { root, halo, cone, path, dot, width: 0 };
    this.marker = new Marker({ element: root, rotationAlignment: 'map', pitchAlignment: 'map', subpixelPositioning: true });
    if (this.shown ?? this.target) this.marker.setLngLat((this.shown ?? this.target!.lngLat) as [number, number]).addTo(this.map);
  }

  private draw(): void {
    const parts = this.parts;
    const marker = this.marker;
    const at = this.shown;
    if (!parts || !marker || !at) return;
    marker.setLngLat(at);
    if (!marker.getElement().isConnected) marker.addTo(this.map);
    const size = Math.max(DOT_PX, circlePx(this.shownAccuracy, at[1], this.map.getZoom()));
    parts.halo.style.width = parts.halo.style.height = `${size}px`;
    parts.dot.classList.toggle(css.rough, (this.target?.accuracy ?? 0) > ROUGH_M);
    parts.dot.dataset.rough = (this.target?.accuracy ?? 0) > ROUGH_M ? 'true' : 'false';
    if (this.headingShown === null || !this.compass) {
      parts.cone.style.display = 'none';
      return;
    }
    const width = coneWidth(this.compass.accuracy);
    if (width !== parts.width) {
      const { w, d } = conePath(width);
      parts.cone.setAttribute('width', String(w));
      parts.cone.setAttribute('height', String(CONE_PX));
      parts.cone.setAttribute('viewBox', `0 0 ${w} ${CONE_PX}`);
      parts.path.setAttribute('d', d);
      const gradient = parts.cone.querySelector('radialGradient');
      gradient?.setAttribute('cx', String(w / 2));
      gradient?.setAttribute('cy', String(CONE_PX));
      parts.cone.dataset.width = String(width);
      parts.width = width;
    }
    parts.cone.style.display = '';
    marker.setRotation(this.headingShown);
  }

  private kick(): void {
    if (this.frame || this.destroyed) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private cancelFrame(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /**
   * How far below the camera's centre the dot goes. The view ends where the sheet starts, or higher
   * where the legend stands over the map's foot in the dot's column (a phone); a card under the
   * search pill (the boundary notice, the calibration hint) pushes the dot and its cone below it as
   * far as the view allows. Measured at most twice a second, not in every frame; where the dot
   * stands eases there (a card that comes or goes moves it, never jumps it).
   */
  private visibleDrop(dt: number, reduced: boolean): { drop: number; settled: boolean } {
    const container = this.map.getContainer();
    const paddedBottom = container.clientHeight - this.padding.bottom;
    const now = performance.now();
    if (now - this.coverAt > 500) {
      this.coverAt = now;
      this.coverTop = overlayTop(container);
      this.cardsFoot = cardsFoot(container, this.padding);
    }
    const room = this.headingShown !== null && this.compass ? CONE_PX : DOT_PX / 2;
    const notAbove = this.cardsFoot === null ? -Infinity : this.cardsFoot + room + 6;
    const wanted = dotY(this.padding.top, this.coverTop === null ? paddedBottom : this.coverTop - 12, paddedBottom, notAbove);
    const shown = this.dotYShown === null || reduced ? wanted : this.dotYShown + (wanted - this.dotYShown) * approach(dt, GLIDE_TAU);
    const settled = Math.abs(wanted - shown) < 0.25;
    this.dotYShown = settled ? wanted : shown;
    return { drop: this.dotYShown - (this.padding.top + paddedBottom) / 2, settled };
  }

  /** Whether the camera is already where this frame would put it (then nothing is drawn again). */
  private cameraAt(centre: LngLat, zoom: number, bearing: number): boolean {
    const map = this.map;
    const at = map.getCenter();
    const padding = map.getPadding();
    return (
      Math.abs(map.getZoom() - zoom) < 1e-4 &&
      Math.abs(shortestTurn(map.getBearing(), bearing)) < 0.01 &&
      metresBetween([at.lng, at.lat], centre) < 0.1 * metresPerPixel(centre[1], zoom) &&
      padding.top === this.padding.top &&
      padding.bottom === this.padding.bottom &&
      padding.left === this.padding.left &&
      padding.right === this.padding.right
    );
  }

  /** The bearing the camera turns to: the heading when turning with the visitor, else north. */
  private wantedBearing(): number {
    return this.state === 'heading' && this.headingShown !== null ? this.headingShown : 0;
  }

  /**
   * From wherever the camera is, a short glide onto the follow position (a jump under reduced
   * motion). Done by the frame loop itself, not by easeTo: the sheet's own padding moves (and the
   * route's) would stop an easeTo half-way, and the loop's next jump would keep that half-way zoom.
   */
  private easeIn(zoomIn: boolean): void {
    if (!(this.shown ?? this.target)) return;
    if (zoomIn && this.map.getZoom() < FOLLOW_MIN_ZOOM) this.zoomTarget = FOLLOW_ZOOM;
    this.gliding = true;
    this.kick();
  }

  private readonly tick = (now: number): void => {
    this.frame = 0;
    const target = this.target;
    if (this.destroyed || !target || !this.marker) return;
    // A long frame (a slow phone, a busy page) moves further, up to a quarter second's worth.
    const dt = Math.min(now - this.last, 250);
    this.last = now;
    const reduced = reducedMotion();

    const k = reduced ? 1 : approach(dt, POSITION_TAU);
    const shown = this.shown ? easePoint(this.shown, target.lngLat, k) : target.lngLat;
    this.shown = shown;
    this.shownAccuracy += (target.accuracy - this.shownAccuracy) * k;
    let moving = metresBetween(shown, target.lngLat) > 0.05 || Math.abs(target.accuracy - this.shownAccuracy) > 0.5;

    if (this.compass) {
      const heading = this.compass.heading;
      if (this.headingShown === null) this.headingShown = heading;
      // Reduced motion: no easing, and no turning for the compass's own tremor.
      else if (reduced) {
        if (Math.abs(shortestTurn(this.headingShown, heading)) > 5) this.headingShown = heading;
      } else this.headingShown = easeAngle(this.headingShown, heading, approach(dt, HEADING_TAU));
      if (!reduced && Math.abs(shortestTurn(this.headingShown, heading)) > 0.2) moving = true;
    }
    this.draw();

    if (this.isFollowing() && !this.paused) {
      const map = this.map;
      const wanted = this.wantedBearing();
      // Turns the short way round, from wherever the map is turned now (north, when turning starts).
      const { bearing, turning } = turnTowards(map.getBearing(), wanted, reduced ? 1 : approach(dt, BEARING_TAU));
      // The turn, the zoom and the glide are read back from the map each frame: while one is under
      // way the camera is moved even when this frame's step is under cameraAt's tolerance, or a
      // short frame would leave the map where it is and the loop would run on for ever.
      let aiming = turning;
      let zoom = map.getZoom();
      if (this.zoomTarget !== null) {
        zoom = reduced ? this.zoomTarget : zoom + (this.zoomTarget - zoom) * approach(dt, GLIDE_TAU);
        if (Math.abs(this.zoomTarget - zoom) < 0.01) {
          zoom = this.zoomTarget;
          this.zoomTarget = null;
        } else aiming = true;
      }
      const { drop, settled } = this.visibleDrop(dt, reduced);
      if (!settled) moving = true;
      let centre = followCentre(shown, bearing, drop, zoom);
      if (this.gliding && !reduced) {
        // Eased on the screen, not in degrees: the dot comes straight onto its place while the zoom grows.
        const zoom0 = map.getZoom();
        const glided = glideCentre(map.getCenter().toArray() as LngLat, followCentre(shown, bearing, drop, zoom0), zoom0, centre, zoom, approach(dt, GLIDE_TAU));
        // Close enough to the follow position (under a pixel): the glide is over.
        if (metresBetween(glided, centre) > metresPerPixel(centre[1], zoom) || this.zoomTarget !== null) {
          centre = glided;
          aiming = true;
        } else this.gliding = false;
      } else this.gliding = false;
      if (aiming) moving = true;
      // Standing still, a compass reading or a fix that changes nothing on the map draws nothing again.
      if (aiming || !this.cameraAt(centre, zoom, bearing)) map.jumpTo({ center: centre, zoom, bearing, padding: this.padding });
    }
    // Whether the loop goes on: what the tests wait for (a long software-drawn frame can look like rest).
    if (this.parts) this.parts.root.dataset.moving = String(moving);
    // Straight on, not through kick(): kick() starts the clock again, and the next frame's dt would
    // then miss the time this frame took (a smaller step every frame than the easing means).
    if (moving && !this.frame && !this.destroyed) this.frame = requestAnimationFrame(this.tick);
  };
}

/**
 * The top of the legend (src/components/map/MapLegend.tsx, marked `data-map-overlay`) in the map's
 * pixels, when it stands in the middle column of the map where the dot is drawn; else null.
 */
function overlayTop(container: HTMLElement): number | null {
  const box = container.getBoundingClientRect();
  const middle = box.left + box.width / 2;
  let top: number | null = null;
  for (const el of document.querySelectorAll<HTMLElement>('[data-map-overlay]')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.left > middle + 24 || r.right < middle - 24 || r.top < box.top) continue;
    top = Math.min(top ?? Infinity, r.top - box.top);
  }
  return top;
}

/**
 * The foot of the live map's cards under the search pill (LiveLayer, `data-live-card`) in the map's
 * pixels, when one stands over the dot's column (the middle of the padded map, give or take the
 * cone's half-width); else null.
 */
function cardsFoot(container: HTMLElement, padding: MapPadding): number | null {
  const box = container.getBoundingClientRect();
  const middle = box.left + padding.left + (box.width - padding.left - padding.right) / 2;
  let foot: number | null = null;
  for (const el of document.querySelectorAll<HTMLElement>('[data-live-card]')) {
    const r = el.getBoundingClientRect();
    if (r.height === 0 || r.left > middle + CONE_PX || r.right < middle - CONE_PX) continue;
    foot = Math.max(foot ?? -Infinity, r.bottom - box.top);
  }
  return foot;
}

/** The nearest point of a pin or road feature to `here`, in metres. */
type WorkGeometry = { type: string; coordinates?: unknown };

function nearestPoint(here: LngLat, geometry: WorkGeometry): { at: LngLat; metres: number } | null {
  if (geometry.type === 'Point') {
    const at = geometry.coordinates as LngLat;
    return { at, metres: metresBetween(here, at) };
  }
  if (geometry.type === 'LineString') return nearestOnLine(here, geometry.coordinates as LngLat[]);
  if (geometry.type === 'MultiLineString') {
    let best: { at: LngLat; metres: number } | null = null;
    for (const part of geometry.coordinates as LngLat[][]) {
      const near = nearestOnLine(here, part as LngLat[]);
      if (near && (!best || near.metres < best.metres)) best = near;
    }
    return best;
  }
  return null;
}
