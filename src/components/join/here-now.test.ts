import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERY_MS, MOVE_M, shouldSend, STALE_MS, usable } from './here-now';
import { broadcastHereStop, HERE_CHANNEL, HERE_STOP } from './here-stop';

// "Keep my area where I am" (SPEC B31, PLAN §2 n): one fix on each opening, then one only after the
// phone has moved 250 m from the last point sent and at most once a minute. Made-up points.
const A = { lng: 90.0, lat: 23.0 };
/** A point `m` metres north of A (one degree of latitude is about 111,195 m). */
const north = (m: number) => ({ lng: A.lng, lat: A.lat + m / 111_195 });
const T = 1_800_000_000_000;

describe('shouldSend(last, fix, now)', () => {
  it('sends the first fix of an opening', () => {
    expect(shouldSend(null, A, T)).toBe(true);
  });

  it('sends nothing under 250 m, however long it has been', () => {
    const last = { ...A, at: T };
    expect(shouldSend(last, north(100), T + 10 * EVERY_MS)).toBe(false);
    expect(shouldSend(last, north(MOVE_M - 5), T + 10 * EVERY_MS)).toBe(false);
  });

  it('sends nothing within a minute, however far the phone moved', () => {
    const last = { ...A, at: T };
    expect(shouldSend(last, north(5_000), T + EVERY_MS - 1)).toBe(false);
  });

  it('sends once both have passed', () => {
    const last = { ...A, at: T };
    expect(shouldSend(last, north(300), T + EVERY_MS)).toBe(true);
    expect(shouldSend(last, north(MOVE_M + 5), T + 2 * EVERY_MS)).toBe(true);
  });

  it('a clock set back counts as no time passed', () => {
    expect(shouldSend({ ...A, at: T }, north(5_000), T - 5 * EVERY_MS)).toBe(false);
  });
});

describe('usable(fix)', () => {
  it('takes a fix the server would take, and not one coarser than 2,000 m', () => {
    expect(usable({ ...A, accuracy: 30 })).toBe(true);
    expect(usable({ ...A, accuracy: 2_000 })).toBe(true);
    expect(usable({ ...A, accuracy: 2_001 })).toBe(false);
    expect(usable({ ...A, accuracy: Number.NaN })).toBe(false);
    expect(usable({ lng: Number.NaN, lat: A.lat, accuracy: 10 })).toBe(false);
  });
});

// Card C15 item 37: after "keep" is turned off in another tab, after sign-out and after the account
// is deleted, no tab may send a position again (CLAUDE.md, the member's exception). Every tab's
// sender stops on a bare "stop" between tabs (BroadcastChannel), and where that is missing or the
// tab was hidden or asleep, it asks the switch's state (a GET with no position) before reading.
describe('the sender stops in every tab', () => {
  const FIX = { coords: { latitude: 23.0, longitude: 90.0, accuracy: 20 }, timestamp: 0 };
  let reads = 0;
  let calls: { method: string; path: string; body: string | null }[] = [];
  let hereOn = true;
  let doc: EventTarget & { hidden: boolean };

  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const posts = () => calls.filter((c) => c.method === 'POST' && c.path === '/api/auth/position');
  const asks = () => calls.filter((c) => c.method === 'GET' && c.path === '/api/auth/here');
  /** Lets the event loop run: a BroadcastChannel message comes as a task, not on a fake timer. */
  const settle = () => new Promise((resolve) => setImmediate(resolve)).then(() => new Promise((resolve) => setImmediate(resolve)));

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    reads = 0;
    calls = [];
    hereOn = true;
    doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('navigator', {
      permissions: { query: async () => ({ state: 'granted' }) },
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) => {
          reads++;
          ok({ ...FIX, timestamp: Date.now() } as GeolocationPosition);
        },
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        calls.push({ method: init?.method ?? 'GET', path, body: typeof init?.body === 'string' ? init.body : null });
        if (path === '/api/auth/here' && (init?.method ?? 'GET') === 'GET') return answer(200, { on: hereOn });
        if (path === '/api/auth/position') return hereOn ? answer(200, { ok: true, here: { placeId: 'U-1' }, followed: true }) : answer(409, { type: 'here_off' });
        return answer(200, { ok: true, on: false, deleted: true });
      }),
    );
  });
  // Each test's sender is stopped after it, so none of them hears the next test's messages.
  let stopSender: (() => void) | null = null;
  afterEach(() => {
    stopSender?.();
    stopSender = null;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Starts the sender and lets its first tick (the opening's fix) go. */
  async function started() {
    const here = await import('./here-now');
    const stopped = vi.fn();
    window.addEventListener(here.HERE_EVENT, (e) => (e as CustomEvent).detail.state === 'stopped' && stopped());
    stopSender = here.startHereNow({ onPlace: () => {} });
    await vi.advanceTimersByTimeAsync(10);
    return { here, stopped };
  }
  /** The next tick a minute on, with the phone moved 300 m (enough to send). */
  async function aMinuteOn() {
    FIX.coords.latitude += 300 / 111_195;
    await vi.advanceTimersByTimeAsync(EVERY_MS + 100);
  }

  it('without a stop it keeps sending on moving (the control)', async () => {
    await started();
    expect(posts()).toHaveLength(1);
    await aMinuteOn();
    expect(posts()).toHaveLength(2);
  });

  it('stops on a bare "stop" from another tab: no read, nothing sent after it', async () => {
    const { stopped } = await started();
    expect(posts()).toHaveLength(1);
    const other = new BroadcastChannel(HERE_CHANNEL);
    other.postMessage(HERE_STOP);
    other.close();
    await settle();
    expect(stopped).toHaveBeenCalledOnce();
    const readsThen = reads;
    await aMinuteOn();
    await aMinuteOn();
    expect(reads).toBe(readsThen);
    expect(posts()).toHaveLength(1);
  });

  it('ignores anything on the channel that is not the bare word', async () => {
    await started();
    const other = new BroadcastChannel(HERE_CHANNEL);
    other.postMessage({ stop: true });
    other.postMessage('go');
    other.close();
    await settle();
    await aMinuteOn();
    expect(posts()).toHaveLength(2);
  });

  it('turning off here (stopHereNow) tells the other tabs with a bare "stop": no position, no account id', async () => {
    const { here } = await started();
    const heard: unknown[] = [];
    const other = new BroadcastChannel(HERE_CHANNEL);
    other.onmessage = (e) => heard.push(e.data);
    await here.turnHere(false);
    await settle();
    other.close();
    expect(heard).toEqual([HERE_STOP]);
    expect(HERE_STOP).toBe('stop');
  });

  it('broadcastHereStop (sign-out, deletion) sends the same bare word and nothing else', async () => {
    const heard: unknown[] = [];
    const other = new BroadcastChannel(HERE_CHANNEL);
    other.onmessage = (e) => heard.push(e.data);
    broadcastHereStop();
    await settle();
    other.close();
    expect(heard).toEqual(['stop']);
  });

  it('with no BroadcastChannel it asks the switch before every read, and stops on "off" without reading', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const { stopped } = await started();
    // Before the read, and again just before the send.
    expect(asks()).toHaveLength(2);
    expect(posts()).toHaveLength(1);
    hereOn = false;
    const readsThen = reads;
    await aMinuteOn();
    expect(asks()).toHaveLength(3);
    expect(reads).toBe(readsThen);
    expect(posts()).toHaveLength(1);
    expect(stopped).toHaveBeenCalledOnce();
    // The ask carries no position.
    expect(asks().every((a) => a.body === null)).toBe(true);
  });

  it('after the tab was hidden it asks before reading again', async () => {
    const { stopped } = await started();
    // The opening's send was asked for, just before it.
    expect(asks()).toHaveLength(1);
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    hereOn = false;
    FIX.coords.latitude += 300 / 111_195;
    await vi.advanceTimersByTimeAsync(5 * EVERY_MS);
    const readsThen = reads;
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10);
    expect(asks()).toHaveLength(2);
    expect(reads).toBe(readsThen);
    expect(posts()).toHaveLength(1);
    expect(stopped).toHaveBeenCalledOnce();
  });

  it('after more than a few minutes between reads (a phone asleep) it asks first', async () => {
    await started();
    // The clock jumps (the timers of a sleeping tab do not run), then the late timer fires.
    vi.setSystemTime(Date.now() + 4 * STALE_MS);
    hereOn = false;
    const readsThen = reads;
    await aMinuteOn();
    expect(asks()).toHaveLength(2);
    expect(reads).toBe(readsThen);
    expect(posts()).toHaveLength(1);
  });

  it('a visible tab with the channel asks nothing while no send is due, and once before each send', async () => {
    await started();
    expect(asks()).toHaveLength(1);
    // A minute on without moving: read, nothing due, nothing asked.
    await vi.advanceTimersByTimeAsync(EVERY_MS + 100);
    expect(asks()).toHaveLength(1);
    expect(posts()).toHaveLength(1);
    await aMinuteOn();
    expect(asks()).toHaveLength(2);
    expect(posts()).toHaveLength(2);
    // Each ask came just before its send.
    const order = calls.filter((c) => c.path === '/api/auth/here' || c.path === '/api/auth/position').map((c) => c.method);
    expect(order).toEqual(['GET', 'POST', 'GET', 'POST']);
  });

  it('turned off on another device (no message reaches this one): the ask says off, no POST, the sender stops', async () => {
    const { stopped } = await started();
    expect(posts()).toHaveLength(1);
    hereOn = false;
    await aMinuteOn();
    expect(posts()).toHaveLength(1);
    expect(stopped).toHaveBeenCalledOnce();
    const readsThen = reads;
    await aMinuteOn();
    expect(reads).toBe(readsThen);
    expect(asks()).toHaveLength(2);
  });

  it('the ask before a send fails (offline, 401, 404): no POST, the sender stops', async () => {
    const base = vi.mocked(fetch).getMockImplementation()!;
    for (const fail of ['network', 401, 404] as const) {
      vi.resetModules();
      vi.mocked(fetch).mockImplementation(base);
      calls = [];
      const { stopped } = await started();
      expect(posts()).toHaveLength(1);
      vi.mocked(fetch).mockImplementation(async (path, init) => {
        calls.push({ method: init?.method ?? 'GET', path: String(path), body: null });
        if (String(path) === '/api/auth/here') {
          if (fail === 'network') throw new TypeError('offline');
          return answer(fail, { type: 'x' });
        }
        return answer(200, { ok: true, here: { placeId: 'U-1' }, followed: true });
      });
      await aMinuteOn();
      expect(posts(), String(fail)).toHaveLength(1);
      expect(stopped, String(fail)).toHaveBeenCalledOnce();
      stopSender?.();
    }
  });

  it('when the ask gets no answer (offline) it reads and sends nothing that tick', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    await started();
    const readsThen = reads;
    vi.mocked(fetch).mockImplementation(async () => {
      throw new TypeError('offline');
    });
    await aMinuteOn();
    expect(reads).toBe(readsThen);
  });
});

describe('every place a member ends sending in the browser says "stop" first (item 37)', () => {
  const root = new URL('../../', import.meta.url).pathname;
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  const files = walk(`${root}components`).map((f) => [f.slice(root.length), readFileSync(f, 'utf8')] as const);
  // Sign-out, deleting the account, deleting the stored position: the requests that end it.
  const ENDS = [/['"`]\/api\/auth\/logout['"`]/, /['"`]\/api\/auth\/account\/delete['"`]/, /['"`]\/api\/auth\/position['"`],\s*\{\s*method:\s*'DELETE'/];

  it('finds the sign-out, the deletion and the position delete in the components', () => {
    const found = files.filter(([, src]) => ENDS.some((re) => re.test(src))).map(([name]) => name);
    expect(found.sort()).toEqual(['components/contrib/AccountPanel.tsx', 'components/join/DeleteAccountPanel.tsx', 'components/join/PositionRow.tsx']);
  });

  it('each says broadcastHereStop() before its request', () => {
    for (const [name, src] of files) {
      for (const re of ENDS) {
        const at = src.search(re);
        if (at < 0) continue;
        const said = src.indexOf('broadcastHereStop()');
        expect(said, `${name} says stop`).toBeGreaterThan(-1);
        expect(said, `${name} says stop before ${re}`).toBeLessThan(at);
      }
    }
  });

  it('only the sender listens, and onHereStop for the others; only here-now.ts and here-stop.ts open the channel', () => {
    const opening = files.filter(([, src]) => /new BroadcastChannel\(/.test(src)).map(([name]) => name);
    expect(opening.sort()).toEqual(['components/join/here-now.ts', 'components/join/here-stop.ts']);
    const listening = files.filter(([, src]) => /\.onmessage\s*=|addEventListener\(\s*['"]message['"]/.test(src) && /HERE_CHANNEL/.test(src)).map(([name]) => name);
    expect(listening.sort()).toEqual(['components/join/here-now.ts', 'components/join/here-stop.ts']);
  });
});
