// The phone's position and compass for the live map (docs/DESIGN.md "Live map"). Its own
// `watchPosition` (MapLibre's GeolocateControl has no heading and no battery saver) and the compass:
// `deviceorientationabsolute` on Android, `webkitCompassHeading` on iPhone once the tap has asked
// for it (./start.ts). Battery: when the phone has been still for 30 s the watch is replaced by one
// fix every 15 s until it moves; while the page is hidden nothing runs, not even a poll that was on
// its way when the page hid. Indoors a precise first fix may not come: one coarse fix (or one the
// phone already has, as round 1's "near me" took) is asked for before giving up. Everything stays
// here: the readings go to the live layer on this screen and nowhere else.

import { StillDetector } from './crossing';
import { headingFromAlpha, headingFromWebkit, metresBetween, type LngLat } from './geo-math';

export interface Fix {
  lngLat: LngLat;
  /** Metres (the radius the phone is 68% sure of). */
  accuracy: number;
  /** performance.now() when it arrived. */
  at: number;
}

export interface CompassReading {
  /** Degrees clockwise from north, of the top of the screen. */
  heading: number;
  /** ± degrees as the phone estimates it; null when it gives no estimate; negative = it cannot tell. */
  accuracy: number | null;
}

export type SensorTrouble = 'denied' | 'unavailable' | 'unsupported';

export interface SensorHandlers {
  fix(fix: Fix): void;
  /** Only before the first fix (afterwards a lost signal just means no new fixes). */
  trouble(kind: SensorTrouble): void;
  heading(reading: CompassReading): void;
}

/** One fix this often while the phone is still. */
const STILL_POLL_MS = 15_000;

type OrientationEventPlus = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };

function screenAngle(): number {
  const angle = typeof screen !== 'undefined' ? screen.orientation?.angle : undefined;
  return typeof angle === 'number' ? angle : 0;
}

export class LiveSensors {
  private running = false;
  private watchId: number | null = null;
  private pollTimer: number | null = null;
  /** `paused`: the page is hidden; an answer still on its way starts nothing new. */
  private mode: 'watch' | 'poll' | 'paused' = 'watch';
  private gotFix = false;
  /** The coarse fix has been asked for (once per start, before the first fix). */
  private coarseAsked = false;
  private compassOn = false;
  private compassEvent: 'deviceorientationabsolute' | 'deviceorientation' | null = null;
  private readonly still = new StillDetector();

  constructor(private readonly on: SensorHandlers) {}

  get active(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.on.trouble('unsupported');
      return;
    }
    this.running = true;
    document.addEventListener('visibilitychange', this.visibility);
    if (!document.hidden) this.watch();
  }

  stop(): void {
    this.running = false;
    this.gotFix = false;
    this.coarseAsked = false;
    this.still.reset();
    this.clearPosition();
    this.compass(false);
    document.removeEventListener('visibilitychange', this.visibility);
  }

  /** Listens to the compass (after the tap's permission on iPhone). */
  compass(on: boolean): void {
    if (on === this.compassOn) return;
    this.compassOn = on;
    if (on && !document.hidden) this.listenCompass();
    else this.unlistenCompass();
  }

  private listenCompass(): void {
    if (this.compassEvent) return;
    // Android Chrome: absolute orientation. iPhone has no such event; its plain event carries the heading.
    this.compassEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(this.compassEvent, this.orientation);
  }

  private unlistenCompass(): void {
    if (!this.compassEvent) return;
    window.removeEventListener(this.compassEvent, this.orientation);
    this.compassEvent = null;
  }

  private readonly orientation = (event: Event): void => {
    const e = event as OrientationEventPlus;
    if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) {
      const accuracy = typeof e.webkitCompassAccuracy === 'number' ? e.webkitCompassAccuracy : null;
      this.on.heading({ heading: headingFromWebkit(e.webkitCompassHeading, screenAngle()), accuracy });
      return;
    }
    // Only an absolute reading points at north; a relative one (Firefox, most computers) does not.
    if (e.alpha === null || e.alpha === undefined) return;
    if (e.type !== 'deviceorientationabsolute' && !e.absolute) return;
    this.on.heading({ heading: headingFromAlpha(e.alpha, screenAngle()), accuracy: null });
  };

  private readonly visibility = (): void => {
    if (!this.running) return;
    if (document.hidden) {
      this.clearPosition();
      this.mode = 'paused';
      this.unlistenCompass();
    } else {
      this.still.reset();
      this.watch();
      if (this.compassOn) this.listenCompass();
    }
  };

  private clearPosition(): void {
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    if (this.pollTimer !== null) window.clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  private watch(): void {
    this.clearPosition();
    this.mode = 'watch';
    this.watchId = navigator.geolocation.watchPosition(this.position, this.failure, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20_000 });
  }

  private poll(): void {
    this.clearPosition();
    this.mode = 'poll';
    const next = () => {
      this.pollTimer = window.setTimeout(() => {
        if (!this.running || this.mode !== 'poll') return;
        navigator.geolocation.getCurrentPosition(
          (p) => {
            this.position(p);
            if (this.running && this.mode === 'poll') next();
          },
          () => {
            if (this.running && this.mode === 'poll') next();
          },
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 15_000 },
        );
      }, STILL_POLL_MS);
    };
    next();
  }

  private readonly position = (p: GeolocationPosition): void => {
    if (!this.running) return;
    const fix: Fix = { lngLat: [p.coords.longitude, p.coords.latitude], accuracy: p.coords.accuracy, at: performance.now() };
    this.gotFix = true;
    const motion = this.still.update(fix.lngLat, fix.accuracy, fix.at, metresBetween);
    // Paused (hidden): the fix is shown when the page comes back; it neither polls nor watches.
    if (this.mode === 'watch' && motion === 'still') this.poll();
    else if (this.mode === 'poll' && motion === 'moving') this.watch();
    this.on.fix(fix);
  };

  private readonly failure = (error: GeolocationPositionError): void => {
    if (!this.running) return;
    if (error.code === error.PERMISSION_DENIED) {
      this.stop();
      this.on.trouble('denied');
      return;
    }
    // No fix in time, or no position source: only before the first fix does it matter. The watch
    // goes on; a coarse fix is asked for once, and only when that fails too is it given up.
    if (this.gotFix || this.coarseAsked) return;
    this.coarseAsked = true;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (!this.gotFix) this.position(p);
      },
      (e) => {
        if (!this.running || this.gotFix) return;
        this.stop();
        this.on.trouble(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: false, maximumAge: 300_000, timeout: 20_000 },
    );
  };
}
