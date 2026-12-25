import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Intent } from '@/lib/posts/intent';
import type { Part } from './member-action';

// What the buttons of one page share (docs/specs/network-3-posts, C1, card 6): one Join sheet at a
// time, and one tap, or one `do` in the address, does one thing, at one button. The buttons
// themselves, in a browser, are in e2e/net3-join-action.spec.ts.

const POST = 'AbCdEfGhIjKlMnOpQrSt-_';
const LIKE: Intent = `like.${POST}`;
/** The mark of the Join sheet's own history entry, as step 2 writes it. */
const MARK = '__deshmapJoin';

let desk: typeof import('./member-action');
/** Every write to the history: the address, and whether Next's router is told (it takes a state without `__NA` as somebody else's). */
let writes: { url: string; told: boolean }[];
let where: { pathname: string; search: string; hash: string };
let held: Map<string, string>;
const fetched = vi.fn();

/** `drawn`: the post is on the page. Its heart may still be on its way. */
function open(address: string, { state = {}, kept, drawn = false }: { state?: object; kept?: { do: Intent; page?: string; at?: number }; drawn?: boolean } = {}) {
  const set = (to: string) => {
    const url = new URL(to, 'https://deshmap.invalid');
    where = { pathname: url.pathname, search: url.search, hash: url.hash };
    return where;
  };
  set(address);
  held = new Map();
  if (kept) held.set('deshmap.do', JSON.stringify({ page: where.pathname, at: Date.now(), ...kept }));
  const history = {
    state: { __NA: true, tree: 'next', ...state } as Record<string, unknown>,
    replaceState(next: Record<string, unknown>, _: string, url: string) {
      writes.push({ url, told: !next.__NA });
      history.state = { ...next, __NA: true };
      Object.assign(window.location, set(url));
    },
  };
  const sessionStorage = { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => void held.set(k, v), removeItem: (k: string) => void held.delete(k) };
  vi.stubGlobal('window', { location: { ...where }, sessionStorage, history });
  vi.stubGlobal('history', history);
  vi.stubGlobal('document', { querySelector: (what: string) => (drawn && what === `[data-post="${POST}"]:not([data-heartless] *)` ? {} : null) });
}

/** A button of the page, as useMemberAction puts it in. */
function button(id: string, member: boolean, intent: Intent = 'post') {
  const part = { intent, member, run: vi.fn(), show: vi.fn(), join: vi.fn<Part['join']>(() => void desk.takeSheet(id)), go: vi.fn() } satisfies Part;
  return { ...part, id, leave: desk.enter(id, part) };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const settled = () => wait(1);

beforeEach(async () => {
  writes = [];
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.resetModules();
  desk = await import('./member-action');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a page that opens with a `do`', () => {
  it('back from Facebook’s yes: the action goes on once, at the first of two buttons', async () => {
    open('/w/C-1?record=C-1&do=post#join=done', { kept: { do: 'post' } });
    const [one, two] = [button('1', true), button('2', true)];
    expect(one.run).not.toHaveBeenCalled(); // every button of the page is in first
    await settled();
    expect(one.run).toHaveBeenCalledTimes(1);
    expect(two.run).not.toHaveBeenCalled();
    expect(one.join).not.toHaveBeenCalled();
    // The page has come back standing at its top: its button is brought into view, and before anything opens over it.
    expect(one.show).toHaveBeenCalledTimes(1);
    expect(one.show.mock.invocationCallOrder[0]).toBeLessThan(one.run.mock.invocationCallOrder[0]);
    expect(two.show).not.toHaveBeenCalled();
    // Out of the address and out of the tab. The router is told, or its next refresh would write it back.
    expect(writes).toEqual([{ url: '/w/C-1?record=C-1', told: true }]);
    expect(held.size).toBe(0);

    // Whatever comes later finds nothing: a button more, the same buttons drawn again.
    const three = button('3', true);
    one.leave();
    const again = button('1', true);
    await settled();
    for (const b of [one, two, again, three]) expect(b.run).toHaveBeenCalledTimes(b === one ? 1 : 0);
  });

  it('a like goes on at its own heart, not at another button', async () => {
    open(`/w/C-1?do=${LIKE}#join=done`, { kept: { do: LIKE } });
    const [post, heart] = [button('1', true), button('2', true, LIKE)];
    await settled();
    expect(post.run).not.toHaveBeenCalled();
    expect(heart.run).toHaveBeenCalledTimes(1);
  });

  it('a heart that is drawn later than the others still gets it, one whose code comes slowly too; much later it does not', async () => {
    for (const [ms, drawn, times] of [[desk.SEEKS_MS - 100, false, 1], [20_000, true, 1], [desk.GOES_ON_MS, true, 0]] as const) {
      vi.resetModules();
      desk = await import('./member-action');
      open(`/w/C-1?do=${LIKE}#join=done`, { kept: { do: LIKE }, drawn });
      const other = button('1', true);
      await settled();
      await wait(ms);
      const heart = button('2', true, LIKE);
      await settled();
      expect(heart.run, `after ${ms} ms`).toHaveBeenCalledTimes(times);
      expect(other.go).not.toHaveBeenCalled();
    }
  });

  it('made by somebody else: nothing runs, nothing opens, and it is gone', async () => {
    const day = 24 * 3600_000;
    const foreign: [string, Parameters<typeof open>[1]][] = [
      ['/w/C-1?do=post', {}],
      [`/w/C-1?do=${LIKE}`, {}],
      ['/w/C-1?do=post#join=done', {}],
      [`/w/C-1?do=${LIKE}#join=done`, {}],
      [`/w/C-1?do=${LIKE}#join=done`, { kept: { do: 'post' } }],
      ['/w/C-1?do=post#join=done', { kept: { do: 'post', page: '/w/C-2' } }],
      ['/w/C-1?do=post#join=done', { kept: { do: 'post', at: Date.now() - day } }],
      ['/w/C-1?do=post#join=done', { kept: { do: 'post', at: Date.now() + day } }],
      ['/w/C-1?do=post&do=post#join=done', { kept: { do: 'post' } }],
      ['/w/C-1?do=junk#join=no', { kept: { do: 'post' } }],
    ];
    for (const member of [true, false]) {
      for (const [address, options] of foreign) {
        vi.resetModules();
        desk = await import('./member-action');
        writes = [];
        open(address, options);
        const parts = [button('1', member), button('2', member, LIKE)];
        await settled();
        for (const b of parts) {
          expect(b.run, `${address} ${member}`).not.toHaveBeenCalled();
          expect(b.join, `${address} ${member}`).not.toHaveBeenCalled();
          expect(b.show, `${address} ${member}`).not.toHaveBeenCalled();
        }
        expect(writes, `${address} ${member}`).toEqual([{ url: '/w/C-1', told: true }]);
        expect(held.size).toBe(0);
      }
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it('on the map a tap is for the place that is open there, not for another one', async () => {
    for (const [address, times] of [['/?place=U-166&do=post#join=done', 1], ['/?place=U-167&do=post#join=done', 0], ['/?do=post#join=done', 0]] as const) {
      vi.resetModules();
      desk = await import('./member-action');
      open(address, { kept: { do: 'post', page: '/?place=U-166' } });
      const b = button('1', true);
      await settled();
      expect(b.run, address).toHaveBeenCalledTimes(times);
    }
  });

  it('an address without one is not touched, whatever else it carries', async () => {
    for (const address of ['/w/C-1', '/w/C-1?record=C-1#records', '/w/C-1#join=done', '/?pane=stories#join=no']) {
      open(address, { kept: { do: 'post' } });
      const b = button('1', false);
      await settled();
      expect(b.join).not.toHaveBeenCalled();
      expect(writes).toEqual([]); // `#join=` alone is JoinButton’s and JoinReturn’s
      // And the tap is spent: its visitor has gone on to another page, not to Facebook and back.
      expect(held.size).toBe(0);
      b.leave();
    }
  });

  it('but a tap whose Join sheet is on its way is not spent by a button that comes in meanwhile', async () => {
    open('/w/C-1', { kept: { do: 'post' } });
    desk.takeSheet('1');
    button('2', false);
    await settled();
    expect(held.size).toBe(1);
  });

  it('nor while its Join sheet waits for a heart that is drawn later than the other buttons', async () => {
    open(`/w/C-1?do=${LIKE}#join=no`, { kept: { do: LIKE } });
    button('1', false);
    await settled();
    button('2', false);
    await settled();
    const heart = button('3', false, LIKE);
    await settled();
    expect(heart.join.mock.calls).toEqual([['#join=no', LIKE]]);
    expect(held.size).toBe(1); // for a second try with Facebook
  });

  it('back from Facebook without a yes: this tab’s visitor gets the Join sheet again, once, with the answer', async () => {
    open('/w/C-1?do=post#join=no', { kept: { do: 'post' } });
    const [one, two] = [button('1', false), button('2', false)];
    await settled();
    expect(one.join.mock.calls).toEqual([['#join=no', 'post']]);
    expect(one.show.mock.invocationCallOrder[0]).toBeLessThan(one.join.mock.invocationCallOrder[0]);
    expect(two.join).not.toHaveBeenCalled();
    // The page's own entry is clean. The router is not told: the sheet stands at the address with
    // `do`, and its closing puts the router right; a write of the router's in between must not take
    // `do` from the sheet's entry, or a second try with Facebook would lose it.
    expect(writes).toEqual([{ url: '/w/C-1', told: false }]);
    // Kept, for the second try.
    expect(held.size).toBe(1);
  });

  it('loaded again with the Join sheet open: the sheet takes its entry back', async () => {
    open('/w/C-1?do=post', { state: { [MARK]: true }, kept: { do: 'post' } });
    const one = button('1', false);
    await settled();
    expect(one.join.mock.calls).toEqual([['', 'post']]);
    expect(writes).toEqual([]);
  });

  it('loaded again after the sign-in: goes on, and the entry is a page’s again', async () => {
    open('/w/C-1?do=post', { state: { [MARK]: true, other: 1 }, kept: { do: 'post' } });
    const one = button('1', true);
    await settled();
    expect(one.run).toHaveBeenCalledTimes(1);
    expect(writes).toEqual([{ url: '/w/C-1', told: true }]);
    expect(held.size).toBe(0); // spent at once, also where no second button comes in
    expect(history.state[MARK]).toBeUndefined();
    expect(history.state.other).toBe(1);
  });

  it('keeps a fragment that is not the sheet’s', async () => {
    open('/w/C-1?do=post#records');
    button('1', true);
    await settled();
    expect(writes).toEqual([{ url: '/w/C-1#records', told: true }]);
  });
});

describe('a new account that Facebook sent to a tab that holds nothing', () => {
  const answer = (body: unknown, ok = true) => fetched.mockResolvedValue({ ok, json: async () => body });

  it('gets the name step when the server knows this browser is in the middle of joining', async () => {
    answer({ joining: true });
    open('/w/C-1?do=post#join=name');
    const [one, two] = [button('1', false), button('2', false)];
    await settled();
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['/api/auth/ways']);
    // Nothing goes on after it: the tap was not made here.
    expect(one.join.mock.calls).toEqual([['#join=name', null]]);
    expect(two.join).not.toHaveBeenCalled();
    expect(writes).toEqual([{ url: '/w/C-1', told: true }]);
  });

  it('and nothing otherwise: a link, an old address, no network', async () => {
    const cases = [
      () => answer({ joining: false }),
      () => answer({}),
      () => answer(null),
      () => answer({ joining: true }, false),
      () => fetched.mockRejectedValue(new TypeError('no network')),
    ];
    for (const set of cases) {
      vi.resetModules();
      desk = await import('./member-action');
      set();
      open('/w/C-1?do=post#join=name');
      const one = button('1', false);
      await settled();
      expect(one.join).not.toHaveBeenCalled();
      expect(one.run).not.toHaveBeenCalled();
    }
  });
});

describe('a like whose post is not on the page that Facebook brings back, with its newest posts alone', () => {
  const OWN = `/p/${POST}`;
  const OTHER: Intent = 'like.zzzzzzzzzzzzzzzzzzzzzz';
  const buttons = (member: boolean) => [button('1', member), button('2', member, OTHER)];
  const went = (all: ReturnType<typeof button>[]) => all.flatMap((b) => b.go.mock.calls.flat());

  it('is given at the post’s own address, once', async () => {
    open(`/w/C-1?do=${LIKE}#join=done`, { kept: { do: LIKE } });
    const all = buttons(true);
    await wait(desk.SEEKS_MS - 100); // its heart may be drawn later than the others
    expect(went(all)).toEqual([]);
    await wait(200);
    expect(went(all)).toEqual([OWN]);
    // Until that page is here, this one is still on screen, and may be drawn again.
    all.push(button('3', true));
    await wait(desk.SEEKS_MS * 2);
    expect(went(all)).toEqual([OWN]);
    for (const b of all) {
      expect(b.run).not.toHaveBeenCalled();
      b.leave();
    }
    open(OWN);
    const heart = button('4', true, LIKE);
    await settled();
    expect(heart.run).toHaveBeenCalledTimes(1);
    expect(heart.go).not.toHaveBeenCalled();
  });

  it('a visitor joins at any button of the page, and it goes on for what was tapped, not for that button', async () => {
    open(`/w/C-1?do=${LIKE}#join=no`, { kept: { do: LIKE } });
    const [one, two] = buttons(false);
    await wait(desk.SEEKS_MS + 100);
    expect(one!.join.mock.calls).toEqual([['#join=no', LIKE]]);
    expect(two!.join).not.toHaveBeenCalled();
    expect(held.size).toBe(1); // for a second try with Facebook

    // The sheet closes signed in, and the page comes back drawn for a member.
    desk.leaveSheet('1');
    desk.goOnAfter('1', LIKE);
    for (const b of [one!, two!]) b.leave();
    const all = buttons(true);
    await wait(desk.SEEKS_MS + 100);
    for (const b of all) expect(b.run).not.toHaveBeenCalled();
    expect(went(all)).toEqual([OWN]);
  });

  it('a new account finds its name step in a tab that holds nothing, too', async () => {
    fetched.mockResolvedValue({ ok: true, json: async () => ({ joining: true }) });
    open(`/w/C-1?do=${LIKE}#join=name`);
    const one = button('1', false);
    await wait(desk.SEEKS_MS + 100);
    expect(one.join.mock.calls).toEqual([['#join=name', null]]);
  });

  it('at the post’s own address nobody is sent anywhere: the page says why it has no heart', async () => {
    open(`${OWN}?do=${LIKE}#join=done`, { kept: { do: LIKE } });
    const all = buttons(true);
    await wait(desk.GOES_ON_MS);
    expect(went(all)).toEqual([]);
    for (const b of all) expect(b.run).not.toHaveBeenCalled();
  });
});

describe('after the Join sheet has closed signed in', () => {
  it('goes on once, at the button that was tapped, when the server says the reader is a member', async () => {
    open('/w/C-1');
    const [one, two] = [button('1', false), button('2', false)];
    await settled();
    desk.goOnAfter('2', 'post');
    // Drawn again, still for a visitor: nothing runs on the browser's word, and it goes on waiting.
    two.leave();
    const twoStill = button('2', false);
    await settled();
    expect(twoStill.run).not.toHaveBeenCalled();

    // The refresh: React takes every button out and puts it back, in the page's order.
    one.leave();
    two.leave();
    const [oneNow, twoNow] = [button('1', true), button('2', true)];
    await settled();
    expect(oneNow.run).not.toHaveBeenCalled();
    expect(twoNow.run).toHaveBeenCalledTimes(1);
    for (const old of [two, twoStill]) expect(old.run).not.toHaveBeenCalled();

    const three = button('3', true);
    await settled();
    expect(three.run).not.toHaveBeenCalled();
    expect(twoNow.run).toHaveBeenCalledTimes(1);
  });

  it('goes on at another button for the same thing when the tapped one is not drawn for a member', async () => {
    open('/w/C-1');
    const [one, two, heart] = [button('1', false), button('2', false), button('3', false, LIKE)];
    desk.goOnAfter('2', 'post');
    for (const b of [one, two, heart]) b.leave();
    const [heartNow, oneNow] = [button('3', true, LIKE), button('1', true)];
    await settled();
    expect(oneNow.run).toHaveBeenCalledTimes(1);
    expect(heartNow.run).not.toHaveBeenCalled();
  });

  it('is dropped when the page takes too long, or is another page by then', async () => {
    open('/w/C-1');
    desk.goOnAfter('1', 'post');
    await wait(desk.GOES_ON_MS + 1);
    const late = button('1', true);
    await settled();
    expect(late.run).not.toHaveBeenCalled();

    desk.goOnAfter('1', 'post');
    open('/w/C-2');
    const elsewhere = button('1', true);
    await settled();
    expect(elsewhere.run).not.toHaveBeenCalled();
    // Dropped, not waiting for a way back.
    open('/w/C-1');
    const back = button('1', true);
    await settled();
    expect(back.run).not.toHaveBeenCalled();
  });
});

describe('signed out meanwhile, though the page was drawn for a member', () => {
  it('the Join sheet opens once the page is drawn for a visitor, at the button that was tapped, and the tap is kept for Facebook', async () => {
    open('/w/C-1');
    const before = [button('1', true), button('2', true)];
    await settled();
    desk.joinAfter('2', 'post');
    const early = button('3', true, LIKE); // drawn while the page is still a member's
    await settled();
    for (const b of [...before, early]) {
      expect(b.join).not.toHaveBeenCalled();
      expect(b.run).not.toHaveBeenCalled();
      b.leave();
    }
    const [one, two] = [button('1', false), button('2', false)];
    await settled();
    expect(two.join).toHaveBeenCalledExactlyOnceWith('', 'post');
    expect(one.join).not.toHaveBeenCalled();
    expect(JSON.parse(held.get('deshmap.do')!)).toMatchObject({ do: 'post', page: '/w/C-1' });
  });
});

describe('one Join sheet at a time', () => {
  it('whoever asks first has it, until it closes', () => {
    expect(desk.takeSheet('1')).toBe(true);
    expect(desk.takeSheet('1')).toBe(false);
    expect(desk.takeSheet('2')).toBe(false);
    desk.leaveSheet('2'); // not its to give
    expect(desk.takeSheet('2')).toBe(false);
    desk.leaveSheet('1');
    expect(desk.takeSheet('2')).toBe(true);
  });

  it('its own address, with `do` for Facebook, is not read while it is open', async () => {
    open('/w/C-1?do=post', { state: { [MARK]: true }, kept: { do: 'post' } });
    desk.takeSheet('1');
    const later = button('2', false);
    await settled();
    expect(later.join).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
    expect(held.size).toBe(1);
  });
});
