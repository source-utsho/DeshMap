import type { Page } from '@playwright/test';

// A phone whose position and camera are made up, for the specs that take photos for a post
// (docs/specs/network-3-posts, C9 to C11). It answers when the test says so: with a position of any age
// and size, with a refusal, or with no camera; and it tells what was asked for and what is still on.
// The camera's picture is black and white bars of 8 px: a part that was blurred is one grey, and the
// rest is not.

export interface Given {
  lat: number;
  lng: number;
  /** Metres. */
  accuracy?: number;
  /** Its own time is so much behind the phone's: an old one, or the satellites' clock. */
  behindMs?: number;
}

interface PhoneInPage {
  asked: number;
  cameras: number;
  cameraError: string | null;
  give(at: Required<Given>): void;
  refuse(code: number): void;
  watching(): number;
  light(): boolean;
}
type InPage = { __phone: PhoneInPage };

export interface MadeUpPhone {
  give(at: Given): Promise<void>;
  /** 1: the member said no. 2: there is none. 3: it took too long. */
  refuse(code: 1 | 2 | 3): Promise<void>;
  /** What the camera answers from now on: an error by its name, or its picture (null). */
  camera(error: string | null): Promise<void>;
  /** How often the phone was asked for a position and for the camera, and whether either is still on. */
  now(): Promise<{ asked: number; cameras: number; watching: number; light: boolean }>;
}

/** Before the page is opened. `real`: Chromium's own position and test camera (playwright.config.ts), which are only watched here. */
export async function madeUpPhone(page: Page, { real = false } = {}): Promise<MadeUpPhone> {
  await page.addInitScript((asItIs: boolean) => {
    const asks = new Map<number, { ok: PositionCallback; fail: PositionErrorCallback; once: boolean }>();
    const tracks: MediaStreamTrack[] = [];
    const devices = navigator.mediaDevices;
    const theirs = { position: navigator.geolocation, camera: devices?.getUserMedia.bind(devices) };
    const answer = (tell: (one: { ok: PositionCallback; fail: PositionErrorCallback }) => void) => {
      for (const [id, one] of [...asks]) {
        if (one.once) asks.delete(id);
        tell(one);
      }
    };
    const phone: PhoneInPage = {
      asked: 0,
      cameras: 0,
      cameraError: null,
      give: ({ lat, lng, accuracy, behindMs }) => answer(({ ok }) => ok({ coords: { latitude: lat, longitude: lng, accuracy }, timestamp: Date.now() - behindMs } as GeolocationPosition)),
      refuse: (code) => answer(({ fail }) => fail({ code, message: '', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError)),
      watching: () => [...asks.values()].filter((one) => !one.once).length,
      light: () => tracks.some((track) => track.readyState === 'live'),
    };
    (window as unknown as InPage).__phone = phone;

    const ask = (once: boolean) => (ok: PositionCallback, fail: PositionErrorCallback, options: PositionOptions) => {
      const id = ++phone.asked;
      asks.set(id, { ok, fail, once });
      if (!asItIs) return id;
      if (once) theirs.position.getCurrentPosition(ok, fail, options);
      else theirsById.set(id, theirs.position.watchPosition(ok, fail, options));
      return id;
    };
    const theirsById = new Map<number, number>();
    const geolocation = {
      watchPosition: ask(false),
      getCurrentPosition: ask(true),
      clearWatch: (id: number) => {
        asks.delete(id);
        if (theirsById.has(id)) theirs.position.clearWatch(theirsById.get(id)!);
      },
    };
    Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });

    if (!devices) return;
    const bars = () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
      const pen = canvas.getContext('2d')!;
      const draw = () => {
        pen.fillStyle = '#fff';
        pen.fillRect(0, 0, 1280, 720);
        pen.fillStyle = '#000';
        for (let x = 0; x < 1280; x += 16) pen.fillRect(x, 0, 8, 720);
      };
      draw();
      const stream = canvas.captureStream(10);
      const timer = setInterval(() => (stream.getTracks().some((track) => track.readyState === 'live') ? draw() : clearInterval(timer)), 100);
      return stream;
    };
    devices.getUserMedia = async (wish) => {
      phone.cameras += 1;
      if (phone.cameraError) throw new DOMException('', phone.cameraError);
      const stream = asItIs ? await theirs.camera!(wish) : bars();
      tracks.push(...stream.getTracks());
      return stream;
    };
  }, real);
  return {
    give: ({ accuracy = 12, behindMs = 0, ...at }) => page.evaluate((one) => (window as unknown as InPage).__phone.give(one), { ...at, accuracy, behindMs }),
    refuse: (code) => page.evaluate((one) => (window as unknown as InPage).__phone.refuse(one), code),
    camera: (error) => page.evaluate((one) => void ((window as unknown as InPage).__phone.cameraError = one), error),
    now: () =>
      page.evaluate(() => {
        const { asked, cameras, watching, light } = (window as unknown as InPage).__phone;
        return { asked, cameras, watching: watching(), light: light() };
      }),
  };
}
