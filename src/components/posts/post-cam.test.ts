import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { broadcastHereStop } from '@/components/join/here-stop';
import { insideAnotherApp, PostCam } from './post-cam';

// The way to a photo and off it again (docs/specs/network-3-posts, C9 to C11): the position first, the
// camera only with a good one, and both off at once. The phone's answers are made up here; the screen,
// with a browser's own, is e2e/net3-photo.spec.ts.

const LIMITS = { maxAccuracyM: 5000, maxAgeSec: 60 };
const NOW = Date.UTC(2026, 11, 25, 8, 0, 0);
const CHROME = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

/** Each is a watch: one that is asked for a single answer is ended with it. */
interface Asked {
  options: PositionOptions;
  ok: PositionCallback;
  fail: PositionErrorCallback;
  on: boolean;
}
let asked: Asked[];
/** The camera's answers to come; a promise that is still open is a member who has not answered yet. */
let camera: (() => Promise<MediaStream>)[];
let cameras: number;
let page: EventTarget & { visibilityState: string };
let signedIn: boolean;
let cam: PostCam;

/** A camera's picture, and whether its light is on. */
class Picture {
  tracks = [Object.assign(new EventTarget(), { readyState: 'live', muted: false, stop() { this.readyState = 'ended'; } })];
  getTracks = () => this.tracks;
  get light() {
    return this.tracks.some((track) => track.readyState === 'live');
  }
}
let picture: Picture;

const give = (accuracy = 12, own = Date.now(), at: Partial<{ lat: number; lng: number }> = {}) => {
  for (const one of asked.filter((a) => a.on)) one.ok({ coords: { latitude: at.lat ?? 24.1, longitude: at.lng ?? 90.5, accuracy }, timestamp: own } as GeolocationPosition);
};
const refuse = (code: 1 | 2 | 3) => {
  for (const one of asked.filter((a) => a.on)) one.fail({ code } as GeolocationPositionError);
};
const watching = () => asked.filter((a) => a.on).length;
const settle = () => vi.advanceTimersByTimeAsync(0);
const say = (visibilityState: 'visible' | 'hidden') => {
  page.visibilityState = visibilityState;
  page.dispatchEvent(new Event('visibilitychange'));
};
const named = (name: string) => () => Promise.reject(new DOMException('', name));

function phone(userAgent = CHROME, missing: { geolocation?: undefined; mediaDevices?: undefined } = {}) {
  vi.stubGlobal('navigator', {
    userAgent,
    geolocation: {
      watchPosition: (ok: PositionCallback, fail: PositionErrorCallback, options: PositionOptions) => asked.push({ ok, fail, options, on: true }),
      clearWatch: (id: number) => void (asked[id - 1]!.on = false),
      getCurrentPosition: () => expect.fail('a question that cannot be taken back'),
    },
    mediaDevices: {
      getUserMedia: () => {
        cameras += 1;
        return (camera.length > 1 ? camera.shift()! : camera[0]!)();
      },
    },
    ...missing,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  asked = [];
  cameras = 0;
  picture = new Picture();
  camera = [async () => (picture = new Picture()) as unknown as MediaStream];
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  signedIn = true;
  vi.stubGlobal('document', page);
  phone();
  cam = new PostCam(LIMITS, async () => signedIn);
});
afterEach(() => {
  cam.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Opened, with a good position. */
async function opened() {
  cam.open();
  give();
  await settle();
  expect(cam.get()).toMatchObject({ at: 'on', shown: true, trouble: null });
}
const allOff = () => {
  expect(watching(), 'the position is not watched').toBe(0);
  expect(picture.light, 'the camera is off').toBe(false);
};

describe('the way to the camera', () => {
  it('asks for nothing before the member’s tap', () => {
    expect(asked).toEqual([]);
    expect(cameras).toBe(0);
    expect(cam.get()).toEqual({ at: 'off', trouble: null, position: null, picture: null, shown: false });
  });

  it('asks for a fresh position, and for the camera only when it has a good one', async () => {
    cam.open();
    expect(asked.map((a) => a.options)).toEqual([{ enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 }]);
    expect(cam.get().at).toBe('position');
    give(6000);
    expect(cameras).toBe(0);
    expect(cam.get()).toMatchObject({ at: 'position', position: { accuracy: 6000 }, trouble: null });
    give(4000); // it became good while the member waited
    expect(cam.get().at).toBe('camera');
    expect(cameras).toBe(1);
    await settle();
    expect(cam.get()).toMatchObject({ at: 'on', shown: true, picture });
    expect(watching()).toBe(1);
  });

  it('does not open on an old position, or twice for two taps', async () => {
    cam.open();
    cam.open();
    expect(asked).toHaveLength(1);
    give(12, NOW - 10 * 60_000);
    expect(cam.get()).toMatchObject({ at: 'position', position: null });
    await vi.advanceTimersByTimeAsync(2000);
    give();
    give();
    await settle();
    expect(cameras).toBe(1);
  });

  it('with no precise position after a while it asks for any', async () => {
    cam.open();
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked[1]).toMatchObject({ options: { enableHighAccuracy: false, maximumAge: 0 } });
    asked[1]!.ok({ coords: { latitude: 24.1, longitude: 90.5, accuracy: 1500 }, timestamp: Date.now() } as GeolocationPosition);
    await settle();
    expect(cam.get()).toMatchObject({ at: 'on', position: { accuracy: 1500 } });
    expect(asked.map((a) => a.on), 'that question ended with its answer').toEqual([true, false]);
  });

  it('a rough answer that was asked for does not take the place of a precise one that came first', async () => {
    cam.open();
    await vi.advanceTimersByTimeAsync(5000);
    asked[0]!.ok({ coords: { latitude: 24.1, longitude: 90.5, accuracy: 9 }, timestamp: Date.now() } as GeolocationPosition);
    asked[1]!.ok({ coords: { latitude: 24.1, longitude: 90.5, accuracy: 1500 }, timestamp: Date.now() } as GeolocationPosition);
    expect(cam.get().position?.accuracy).toBe(9);
  });

  it('a phone that lies still is asked again before its position gets old', async () => {
    await opened();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toMatchObject({ on: true, options: { enableHighAccuracy: true, maximumAge: 0 } });
    give(8);
    expect(cam.get().position).toMatchObject({ accuracy: 8, at: Date.now() });
    expect(watching()).toBe(1);
    await vi.advanceTimersByTimeAsync(19_000);
    give(8);
    await vi.advanceTimersByTimeAsync(19_000);
    expect(asked).toHaveLength(2);
    // Without an answer it asks again, one question at a time.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked.length).toBeGreaterThan(3);
    expect(watching()).toBe(2);
  });
});

describe('no camera: why', () => {
  it.each<[string, () => void]>([
    ['refused', () => refuse(1)],
    ['nowhere', () => (refuse(2), refuse(2))],
    ['nowhere', () => (refuse(3), refuse(2))],
    ['outside', () => give(12, Date.now(), { lat: 28.6, lng: 77.2 })],
  ])('%s', async (trouble, answer) => {
    cam.open();
    answer();
    await settle();
    expect(cam.get()).toMatchObject({ at: 'off', trouble, shown: false });
    expect(cameras).toBe(0);
    expect(asked.filter((a) => a.on)).toEqual([]);
  });

  it('nothing but a rough position for a minute, or none', async () => {
    cam.open();
    for (let s = 0; s < 60; s += 5) {
      expect(cam.get()).toMatchObject({ at: 'position', trouble: null });
      give(6000);
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(cam.get()).toMatchObject({ at: 'off', trouble: 'rough', position: { accuracy: 6000 } });
    expect(watching()).toBe(0);
    cam.open();
    expect(cam.get()).toMatchObject({ at: 'position', trouble: null, position: null });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(cam.get()).toMatchObject({ at: 'off', trouble: 'nowhere' });
    // One rough answer and then silence: it was rough, not missing.
    cam.open();
    give(7000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(cam.get()).toMatchObject({ at: 'off', trouble: 'rough', position: { accuracy: 7000 } });
  });

  it.each([
    ['cameraRefused', 'NotAllowedError'],
    ['cameraRefused', 'SecurityError'],
    ['noCamera', 'NotFoundError'],
    ['noCamera', 'OverconstrainedError'],
    ['cameraBroken', 'NotReadableError'],
    ['cameraBroken', 'AbortError'],
  ])('%s, when the phone says %s; and the position is not watched any more', async (trouble, error) => {
    camera = [named(error)];
    cam.open();
    give();
    await settle();
    expect(cam.get()).toMatchObject({ at: 'off', trouble, shown: false });
    expect(watching()).toBe(0);
  });

  it('inside another app: one word for the camera and the position, neither asked for where there is no camera at all', async () => {
    phone(CHROME, { mediaDevices: undefined });
    cam.open();
    expect(cam.get()).toMatchObject({ at: 'off', trouble: 'otherBrowser' });
    expect(asked).toEqual([]);

    phone(`${CHROME} [FB_IAB/FB4A;FBAV/500.0;]`);
    cam.open();
    refuse(1);
    expect(cam.get().trouble).toBe('otherBrowser');
    camera = [named('NotAllowedError')];
    cam.open();
    give();
    await settle();
    expect(cam.get()).toMatchObject({ at: 'off', trouble: 'otherBrowser' });
  });

  it('knows another app by what its browser calls itself', () => {
    const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
    expect(insideAnotherApp({ userAgent: CHROME })).toBe(false);
    expect(insideAnotherApp({ userAgent: `${iPhone} Version/19.0 Mobile/15E148 Safari/604.1` })).toBe(false);
    expect(insideAnotherApp({ userAgent: `${iPhone} CriOS/140.0 Mobile/15E148 Safari/604.1` })).toBe(false);
    expect(insideAnotherApp({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15' })).toBe(false);
    expect(insideAnotherApp({ userAgent: `${iPhone} Mobile/15E148`, standalone: true }), 'DeshMap put on the home screen').toBe(false);
    expect(insideAnotherApp({ userAgent: `${iPhone} Mobile/15E148` })).toBe(true);
    expect(insideAnotherApp({ userAgent: `${iPhone} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]` })).toBe(true);
    expect(insideAnotherApp({ userAgent: `${iPhone} Mobile/15E148 Instagram 300.0` })).toBe(true);
    expect(insideAnotherApp({ userAgent: 'Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36' })).toBe(true);
  });
});

describe('off again', () => {
  it('at once when the member is done; a position or a picture that comes later is not used', async () => {
    let late!: (stream: MediaStream) => void;
    camera = [() => new Promise((resolve) => (late = resolve))];
    cam.open();
    const [first] = asked;
    give();
    expect(cam.get().at).toBe('camera');
    cam.stop();
    expect(cam.get()).toEqual({ at: 'off', trouble: null, position: null, picture: null, shown: false });
    late(picture as unknown as MediaStream); // the member said yes after closing it
    first!.ok({ coords: { latitude: 24.1, longitude: 90.5, accuracy: 9 }, timestamp: Date.now() } as GeolocationPosition);
    await settle();
    allOff();
    expect(cam.get()).toMatchObject({ at: 'off', position: null });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(asked).toHaveLength(1);
    expect(cam.get()).toMatchObject({ at: 'off', trouble: null });
  });

  it('for good: no question is left open to the phone, a late answer to one is not used, and the tab is not listened to any more', async () => {
    cam.open();
    await vi.advanceTimersByTimeAsync(5000);
    const [, aside] = asked;
    expect(watching()).toBe(2);
    cam.stop();
    expect(watching()).toBe(0);
    aside!.ok({ coords: { latitude: 24.1, longitude: 90.5, accuracy: 9 }, timestamp: Date.now() } as GeolocationPosition);
    aside!.fail({ code: 1 } as GeolocationPositionError);
    say('hidden');
    say('visible');
    await settle();
    expect(asked).toHaveLength(2);
    expect(cameras).toBe(0);
    expect(cam.get()).toEqual({ at: 'off', trouble: null, position: null, picture: null, shown: false });
  });

  it('while the tab is hidden; shown again, position and camera come back by themselves, and the view stays', async () => {
    await opened();
    say('hidden');
    allOff();
    expect(cam.get()).toMatchObject({ at: 'position', picture: null, shown: true });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(asked.filter((a) => a.on)).toEqual([]);
    expect(cam.get()).toMatchObject({ at: 'position', trouble: null });
    say('visible');
    await settle();
    expect(watching()).toBe(1);
    expect(cameras, 'the position of before is old by now').toBe(1);
    give();
    await settle();
    expect(cam.get()).toMatchObject({ at: 'on', shown: true, picture });
    expect(picture.light).toBe(true);
  });

  it('hidden while the phone was still asking: what it answers later is let go at once', async () => {
    let late!: (stream: MediaStream) => void;
    camera = [() => new Promise((resolve) => (late = resolve)), async () => picture as unknown as MediaStream];
    cam.open();
    give();
    const early = new Picture();
    say('hidden');
    late(early as unknown as MediaStream);
    await settle();
    expect(early.light).toBe(false);
    say('visible');
    await settle();
    expect(cam.get()).toMatchObject({ at: 'on', picture });
  });

  it('signed out while the tab was hidden: nothing comes back on', async () => {
    await opened();
    say('hidden');
    signedIn = false;
    say('visible');
    await settle();
    allOff();
    expect(asked.filter((a) => a.on)).toEqual([]);
    expect(cameras).toBe(1);
    expect(cam.get()).toMatchObject({ at: 'off', shown: false });
  });

  it('hidden again before it is known who is signed in: nothing comes on in the hidden tab', async () => {
    let answer!: (yes: boolean) => void;
    cam = new PostCam(LIMITS, () => new Promise((resolve) => (answer = resolve)));
    await opened();
    say('hidden');
    say('visible');
    say('hidden');
    answer(true);
    await settle();
    allOff();
  });

  it('when another tab signs out', async () => {
    vi.useRealTimers(); // the word between tabs comes as a task
    await opened2();
    broadcastHereStop();
    await vi.waitFor(() => expect(cam.get().at).toBe('off'));
    allOff();
    expect(cam.get()).toMatchObject({ shown: false, trouble: null });
  });

  it('when the member takes the position back, with a word for it; a lost signal does not close it', async () => {
    await opened();
    refuse(2);
    refuse(3);
    expect(cam.get().at).toBe('on');
    refuse(1);
    allOff();
    expect(cam.get()).toMatchObject({ at: 'off', shown: false, trouble: 'refused' });
  });

  it('when the phone takes the camera away', async () => {
    await opened();
    picture.tracks[0]!.readyState = 'ended';
    picture.tracks[0]!.dispatchEvent(new Event('ended'));
    allOff();
    expect(cam.get()).toMatchObject({ at: 'off', shown: false, trouble: 'cameraBroken' });
  });

  it('a call takes the picture: no photo until it goes on; when it does not, the camera goes off and says why', async () => {
    await opened();
    const [track] = picture.tracks;
    const mute = (on: boolean) => {
      track!.muted = on;
      track!.dispatchEvent(new Event(on ? 'mute' : 'unmute'));
    };
    mute(true);
    expect(cam.get()).toMatchObject({ at: 'camera', shown: true, picture });
    await vi.advanceTimersByTimeAsync(9_000);
    mute(false);
    expect(cam.get()).toMatchObject({ at: 'on', shown: true });
    await vi.advanceTimersByTimeAsync(9_000);
    give();
    expect(cam.get()).toMatchObject({ at: 'on', trouble: null });
    mute(true);
    await vi.advanceTimersByTimeAsync(10_000);
    allOff();
    expect(cam.get()).toMatchObject({ at: 'off', shown: false, trouble: 'cameraBroken' });
    // One that is dark from the start; and closed meanwhile, nothing is said any more.
    camera = [async () => (picture = Object.assign(new Picture(), { tracks: [Object.assign(new Picture().tracks[0]!, { muted: true })] })) as unknown as MediaStream];
    cam.open();
    give();
    await settle();
    expect(cam.get()).toMatchObject({ at: 'camera', shown: true });
    cam.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(cam.get()).toMatchObject({ at: 'off', trouble: null });
  });

  it('and can be opened anew', async () => {
    await opened();
    cam.stop();
    await opened();
    expect(cameras).toBe(2);
    expect(watching()).toBe(1);
  });
});

async function opened2() {
  cam.open();
  give();
  await vi.waitFor(() => expect(cam.get().at).toBe('on'));
}
