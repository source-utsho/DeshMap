import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COARSE_AFTER_MS, LiveSensors, type Fix, type SensorTrouble } from './sensors';

// The phone's position for the live map (docs/DESIGN.md "Live map", battery): a fake geolocation
// and a fake page, with fake timers, so that half a minute standing still takes no time.

const HERE = { longitude: 90.2759, latitude: 23.7721 };

type Ok = (p: GeolocationPosition) => void;
type Fail = (e: GeolocationPositionError) => void;

function position(accuracy = 10): GeolocationPosition {
  return { coords: { ...HERE, accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() } as unknown as GeolocationPosition;
}

function error(code: 1 | 2 | 3): GeolocationPositionError {
  return { code, message: '', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError;
}

/** A geolocation whose answers the test gives by hand; it counts what was asked of it. */
class FakeGeo {
  watches = new Map<number, { ok: Ok; fail: Fail }>();
  /** getCurrentPosition calls still waiting for their answer, oldest first. */
  pending: { ok: Ok; fail: Fail; options?: PositionOptions }[] = [];
  asked = 0;
  private next = 1;
  watchPosition = (ok: Ok, fail: Fail) => {
    const id = this.next++;
    this.watches.set(id, { ok, fail });
    return id;
  };
  clearWatch = (id: number) => {
    this.watches.delete(id);
  };
  getCurrentPosition = (ok: Ok, fail: Fail, options?: PositionOptions) => {
    this.asked++;
    this.pending.push({ ok, fail, options });
  };
  /** Every running watch sends this fix. */
  send(p = position()) {
    for (const w of [...this.watches.values()]) w.ok(p);
  }
  fail(e: GeolocationPositionError) {
    for (const w of [...this.watches.values()]) w.fail(e);
  }
}

class FakeDocument {
  hidden = false;
  private listeners: (() => void)[] = [];
  addEventListener(_type: string, fn: () => void) {
    this.listeners.push(fn);
  }
  removeEventListener(_type: string, fn: () => void) {
    this.listeners = this.listeners.filter((f) => f !== fn);
  }
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    for (const fn of [...this.listeners]) fn();
  }
}

let geo: FakeGeo;
let doc: FakeDocument;
let fixes: Fix[];
let troubles: SensorTrouble[];
let sensors: LiveSensors;

beforeEach(() => {
  vi.useFakeTimers();
  geo = new FakeGeo();
  doc = new FakeDocument();
  vi.stubGlobal('navigator', { geolocation: geo });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} });
  fixes = [];
  troubles = [];
  sensors = new LiveSensors({ fix: (f) => fixes.push(f), trouble: (t) => troubles.push(t), heading: () => {} });
});

afterEach(() => {
  sensors.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A phone lying still, one fix a second from its watch, until the watch is replaced by polling. */
function standStill(seconds: number) {
  for (let i = 0; i < seconds; i++) {
    geo.send();
    vi.advanceTimersByTime(1000);
  }
}

describe('battery', () => {
  it('replaces the watch by one fix every 15 s once the phone has been still for 30 s', () => {
    sensors.start();
    expect(geo.watches.size).toBe(1);
    standStill(32);
    expect(geo.watches.size).toBe(0);
    expect(geo.asked).toBe(0);
    vi.advanceTimersByTime(15_000);
    expect(geo.asked).toBe(1);
  });

  it('asks nothing while the page is hidden, not even when a poll was on its way as it hid', () => {
    sensors.start();
    standStill(32);
    vi.advanceTimersByTime(15_000);
    expect(geo.pending).toHaveLength(1);
    doc.setHidden(true);
    // The answer comes after the page hid, and says the phone moved (a fix far from the others).
    geo.pending.shift()!.ok({ ...position(), coords: { ...position().coords, latitude: HERE.latitude + 0.01 } } as GeolocationPosition);
    vi.advanceTimersByTime(60_000);
    expect(geo.asked).toBe(1);
    expect(geo.watches.size).toBe(0);
    // Shown again: watching again, from the start.
    doc.setHidden(false);
    expect(geo.watches.size).toBe(1);
  });

  it('a failed poll on its way as the page hid starts nothing either', () => {
    sensors.start();
    standStill(32);
    vi.advanceTimersByTime(15_000);
    doc.setHidden(true);
    geo.pending.shift()!.fail(error(3));
    vi.advanceTimersByTime(60_000);
    expect(geo.asked).toBe(1);
    expect(geo.watches.size).toBe(0);
  });
});

describe('the first fix', () => {
  it('when no precise fix comes, asks once for a coarse one (or one the phone has) and follows with it', () => {
    sensors.start();
    geo.fail(error(3));
    expect(troubles).toEqual([]);
    expect(geo.pending).toHaveLength(1);
    expect(geo.pending[0].options).toMatchObject({ enableHighAccuracy: false, maximumAge: 300_000 });
    // The watch goes on meanwhile; a second timeout asks nothing more.
    expect(geo.watches.size).toBe(1);
    geo.fail(error(3));
    expect(geo.asked).toBe(1);
    geo.pending.shift()!.ok(position(900));
    expect(fixes).toHaveLength(1);
    expect(fixes[0].accuracy).toBe(900);
    expect(troubles).toEqual([]);
  });

  it('says the position is unavailable (not refused) only when the coarse fix fails too', () => {
    sensors.start();
    geo.fail(error(2));
    geo.pending.shift()!.fail(error(2));
    expect(troubles).toEqual(['unavailable']);
    expect(geo.watches.size).toBe(0);
  });

  // X1 check minors: the coarse fix no longer waits for the precise watch's 20 s timeout, and an
  // answer to an earlier start cannot end a new one.
  it('asks for the coarse fix after 5 s without a fix, before the precise watch times out', () => {
    sensors.start();
    vi.advanceTimersByTime(COARSE_AFTER_MS - 1);
    expect(geo.asked).toBe(0);
    vi.advanceTimersByTime(1);
    expect(geo.asked).toBe(1);
    expect(geo.pending[0].options).toMatchObject({ enableHighAccuracy: false });
    geo.pending.shift()!.ok(position(900));
    expect(fixes).toHaveLength(1);
    // the precise watch timing out later asks nothing more and is no trouble
    geo.fail(error(3));
    expect(geo.asked).toBe(1);
    expect(troubles).toEqual([]);
  });

  it('a failed coarse fix gives up only when the precise watch has failed too', () => {
    sensors.start();
    vi.advanceTimersByTime(COARSE_AFTER_MS);
    geo.pending.shift()!.fail(error(2));
    expect(troubles).toEqual([]);
    expect(geo.watches.size).toBe(1);
    geo.fail(error(3));
    expect(troubles).toEqual(['unavailable']);
    expect(geo.watches.size).toBe(0);
  });

  it('a coarse answer to an earlier start neither ends nor feeds a new start', () => {
    sensors.start();
    geo.fail(error(3));
    const old = geo.pending.shift()!;
    sensors.stop();
    sensors.start();
    old.fail(error(2));
    expect(troubles).toEqual([]);
    expect(geo.watches.size).toBe(1);
    old.ok(position(900));
    expect(fixes).toHaveLength(0);
  });

  it('no coarse fix is asked for once a precise one has come', () => {
    sensors.start();
    geo.send();
    vi.advanceTimersByTime(COARSE_AFTER_MS * 2);
    expect(geo.asked).toBe(0);
  });

  it('a refusal is a refusal at once', () => {
    sensors.start();
    geo.fail(error(1));
    expect(troubles).toEqual(['denied']);
    expect(geo.asked).toBe(0);
  });

  it('after a first fix, a lost signal is no trouble at all', () => {
    sensors.start();
    geo.send();
    geo.fail(error(3));
    expect(troubles).toEqual([]);
    expect(geo.asked).toBe(0);
  });
});
