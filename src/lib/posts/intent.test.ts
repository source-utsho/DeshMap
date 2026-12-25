import { afterEach, describe, expect, it, vi } from 'vitest';
import { newIdentityId } from '../identity/token';
import { arrivalOf, carriesIntent, forgetIntent, intentOf, isIntent, keepIntent, KEPT_MS, keptIntent, pageOf, withIntent, type Intent } from './intent';

// C1's rule about addresses (docs/specs/network-3-posts, card 6): an address never acts for a member.

const ID = 'AbCdEfGhIjKlMnOpQrSt-_';
const LIKE: Intent = `like.${ID}`;
const WORK = '/w/C-1';

afterEach(() => vi.unstubAllGlobals());

/** This tab's sessionStorage, as far as the module uses it. */
function tab() {
  const held = new Map<string, string>();
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
    removeItem: (key: string) => void held.delete(key),
    held,
  };
}

describe('the four actions an address can name', () => {
  it('posting, and a like, a comment or a report of one post', () => {
    for (const good of ['post', LIKE, `comment.${ID}`, `report.${ID}`]) expect(isIntent(good), good).toBe(true);
    // An id as the server makes one.
    for (let i = 0; i < 50; i++) expect(isIntent(`like.${newIdentityId()}`)).toBe(true);
  });

  it('anything else is nothing', () => {
    const bad = [
      '', 'POST', 'Post', ' post', 'post ', 'post\n', 'post.', `post.${ID}`, 'posts', 'delete', `delete.${ID}`, 'like', 'like.', ID,
      `like.${ID.slice(1)}`, `like.${ID}A`, `like.${ID.slice(1)}.`, `like.${ID.slice(1)}=`, `like.${ID.slice(1)}/`, `like.${ID.slice(1)} `, `like.${ID}\n`,
      `Like.${ID}`, `like:${ID}`, `like.like.${ID}`, `like.${ID},like.${ID}`, 'like.<script>alert(1)</scr', '__proto__', 'constructor',
    ];
    for (const value of bad) expect(isIntent(value), JSON.stringify(value)).toBe(false);
    for (const value of [null, undefined, 1, true, {}, ['post']]) expect(isIntent(value)).toBe(false);
  });
});

describe('the address', () => {
  it('names one action, or none', () => {
    expect(intentOf('?do=post')).toBe('post');
    expect(intentOf(`?place=U-166&do=${LIKE}&pane=stories`)).toBe(LIKE);
    expect(intentOf('')).toBeNull();
    expect(intentOf('?place=U-166')).toBeNull();
    expect(intentOf('?do=')).toBeNull();
    expect(intentOf('?do=junk')).toBeNull();
    // Two are none, even the same twice: nobody can say which was meant.
    expect(intentOf(`?do=post&do=${LIKE}`)).toBeNull();
    expect(intentOf('?do=post&do=post')).toBeNull();
    expect(intentOf('?DO=post')).toBeNull();
  });

  it('is known to carry one, whatever it says, so it can be taken out', () => {
    for (const search of ['?do=post', '?do', '?do=', '?do=junk', '?a=1&do=x&do=y', '?d%6F=post']) expect(carriesIntent(search), search).toBe(true);
    for (const search of ['', '?', '?todo=1', '?place=do', '?a=do=post', '?DO=post']) expect(carriesIntent(search), search).toBe(false);
  });

  it('gets the action and loses it, and keeps everything else as it was written', () => {
    expect(withIntent('', 'post')).toBe('?do=post');
    expect(withIntent('?', 'post')).toBe('?do=post');
    expect(withIntent('?place=U-166&pane=stories', LIKE)).toBe(`?place=U-166&pane=stories&do=${LIKE}`);
    // One at a time: the last tap counts.
    expect(withIntent(`?do=post&place=U-166&do=x`, LIKE)).toBe(`?place=U-166&do=${LIKE}`);
    expect(withIntent('?do=post', null)).toBe('');
    expect(withIntent('', null)).toBe('');
    expect(withIntent('?d%6F=post&a=1', null)).toBe('?a=1');
    // Not written anew by URLSearchParams, which would turn "%20" into "+" and "~" into "%7E".
    expect(withIntent('?q=a%20b~c&do=post&empty=&flag&u=%E0%A6%95', null)).toBe('?q=a%20b~c&empty=&flag&u=%E0%A6%95');
    expect(withIntent('?q=a%20b~c&flag', 'post')).toBe('?q=a%20b~c&flag&do=post');
  });

  it('that goes round comes back the same', () => {
    for (const search of ['', '?place=U-166', '?q=a%20b&f=1&f=2']) {
      expect(intentOf(withIntent(search, LIKE))).toBe(LIKE);
      expect(withIntent(withIntent(search, LIKE), null)).toBe(search);
    }
  });
});

describe('the page a tap belongs to', () => {
  it('is its path, and on the map what is open there', () => {
    for (const [address, page] of [
      ['/w/C-1', '/w/C-1'],
      ['/w/C-1?record=C-2&do=post', '/w/C-1'],
      ['/place/T-4?place=U-1', '/place/T-4'],
      ['/', '/'],
      ['/?pane=now&do=post', '/'],
      ['/?place=U-166&pane=now&do=post', '/?place=U-166'],
      ['/?work=C-1&place=U-166', '/?place=U-166&work=C-1'],
      ['/?place=&work=', '/'],
    ]) {
      const url = new URL(address, 'https://deshmap.invalid');
      expect(pageOf(url), address).toBe(page);
    }
    expect(pageOf(new URL('https://deshmap.invalid/?place=U-166'))).not.toBe(pageOf(new URL('https://deshmap.invalid/?place=U-167')));
  });
});

describe('what this tab holds', () => {
  const now = Date.UTC(2026, 11, 25, 8);

  it('is the tap, for its own page and for half an hour', () => {
    const store = tab();
    keepIntent('post', WORK, now, store);
    expect(keptIntent(WORK, now, store)).toBe('post');
    expect(keptIntent(WORK, now + KEPT_MS, store)).toBe('post');
    expect(keptIntent(WORK, now + KEPT_MS + 1, store)).toBeNull();
    // A clock that was put back since: not known how old it is.
    expect(keptIntent(WORK, now - 1, store)).toBeNull();
    expect(keptIntent('/w/C-10', now, store)).toBeNull();
    expect(keptIntent('/', now, store)).toBeNull();
  });

  it('is one action: the last tap', () => {
    const store = tab();
    keepIntent('post', WORK, now, store);
    keepIntent(LIKE, '/', now, store);
    expect(keptIntent(WORK, now, store)).toBeNull();
    expect(keptIntent('/', now, store)).toBe(LIKE);
    forgetIntent(store);
    expect(keptIntent('/', now, store)).toBeNull();
    expect(store.held.size).toBe(0);
  });

  it('is nothing when it is not what the tap wrote', () => {
    const store = tab();
    keepIntent('post', WORK, now, store);
    const [key] = store.held.keys();
    const at = now;
    for (const raw of ['', 'post', 'null', '1', '[]', '{}', '{', JSON.stringify({ do: 'junk', page: WORK, at }), JSON.stringify({ do: 'post', page: WORK }), JSON.stringify({ do: 'post', page: WORK, at: String(at) }), JSON.stringify({ do: ['post'], page: WORK, at }), JSON.stringify({ do: 'post', at })]) {
      store.held.set(key, raw);
      expect(keptIntent(WORK, now, store), raw).toBeNull();
    }
  });

  it('is nothing, and no error, without sessionStorage', () => {
    // Refused altogether (all cookies blocked), missing, and refusing each use (a full or a dead store).
    const refusing = () => {
      throw new DOMException('no', 'SecurityError');
    };
    const windows = [
      Object.defineProperty({}, 'sessionStorage', { get: refusing }),
      { sessionStorage: null },
      { sessionStorage: { getItem: refusing, setItem: refusing, removeItem: refusing } },
    ];
    for (const window of windows) {
      vi.stubGlobal('window', window);
      expect(() => keepIntent('post', WORK)).not.toThrow();
      expect(keptIntent(WORK)).toBeNull();
      expect(() => forgetIntent()).not.toThrow();
    }
  });

  it('is in the tab itself, with the time of now, when nothing else is said', () => {
    const store = tab();
    vi.stubGlobal('window', { sessionStorage: store });
    keepIntent('post', WORK);
    expect(keptIntent(WORK)).toBe('post');
    forgetIntent();
    expect(keptIntent(WORK)).toBeNull();
  });
});

describe('an address that names an action, when the page opens', () => {
  const NOTHING = { act: 'nothing' };
  const BACK = ['#join=done', '#join=no', '#join=retry', '#join=refused', '#join=taken', '#join=too_many', '#join=limited', '#join=name', '#join=junk', '#join='];

  it('never acts for a member when this tab does not hold it', () => {
    for (const intent of ['post', LIKE, `comment.${ID}`, `report.${ID}`] as Intent[]) {
      const others = [null, intent === 'post' ? LIKE : 'post', `like.${ID.slice(0, 21)}A`] as (Intent | null)[];
      for (const kept of others) {
        for (const hash of ['', '#posts', ...BACK]) {
          expect(arrivalOf({ search: `?do=${intent}`, hash, kept, member: true }), `${intent} ${hash} ${kept}`).toEqual(NOTHING);
        }
      }
    }
  });

  it('opens nothing for a visitor either, but the name step of somebody who has just come from Facebook, if the server says so', () => {
    for (const hash of ['', '#posts', ...BACK.filter((h) => h !== '#join=name')]) {
      expect(arrivalOf({ search: '?do=post', hash, kept: null, member: false }), hash).toEqual(NOTHING);
      expect(arrivalOf({ search: '?do=post', hash, kept: LIKE, member: false }), hash).toEqual(NOTHING);
    }
    // Facebook's app gives the answer to a new tab, which holds nothing. The server knows this browser.
    expect(arrivalOf({ search: '?do=post', hash: '#join=name', kept: null, member: false })).toEqual({ act: 'ask', intent: 'post', back: '#join=name' });
  });

  it('does nothing when it names no action, or two', () => {
    for (const search of ['?do=junk', '?do=', '?do=post&do=post', `?do=post&do=${LIKE}`]) {
      for (const member of [true, false]) {
        for (const hash of ['', '#join=done', '#join=name']) expect(arrivalOf({ search, hash, kept: 'post', member }), search + hash).toEqual(NOTHING);
      }
    }
  });

  it('goes on with this tab’s own tap once Facebook has said yes', () => {
    for (const intent of ['post', LIKE, `comment.${ID}`, `report.${ID}`] as Intent[]) {
      expect(arrivalOf({ search: `?a=1&do=${intent}`, hash: '#join=done', kept: intent, member: true })).toEqual({ act: 'run', intent });
    }
  });

  it('asks this tab’s own visitor to join again, with the line of what went wrong', () => {
    for (const hash of BACK) expect(arrivalOf({ search: '?do=post', hash, kept: 'post', member: false })).toEqual({ act: 'join', intent: 'post', back: hash });
    // Loaded again with the sheet open: the sheet is opened again. Another fragment is none of its business.
    expect(arrivalOf({ search: '?do=post', hash: '', kept: 'post', member: false })).toEqual({ act: 'join', intent: 'post', back: '' });
    expect(arrivalOf({ search: '?do=post', hash: '#posts', kept: 'post', member: false })).toEqual({ act: 'join', intent: 'post', back: '' });
  });

  it('loaded again after the sign-in, opens what still has to be sent, but gives no like', () => {
    // Between the tap and this page somebody signed in, perhaps in another tab and as somebody else.
    for (const intent of ['post', `comment.${ID}`, `report.${ID}`] as Intent[]) expect(arrivalOf({ search: `?do=${intent}`, hash: '', kept: intent, member: true })).toEqual({ act: 'run', intent });
    expect(arrivalOf({ search: `?do=${LIKE}`, hash: '', kept: LIKE, member: true })).toEqual(NOTHING);
    // Facebook did not say yes, and yet the reader is a member: not by this sign-in.
    for (const hash of BACK.filter((h) => h !== '#join=done')) expect(arrivalOf({ search: '?do=post', hash, kept: 'post', member: true }), hash).toEqual(NOTHING);
  });
});
