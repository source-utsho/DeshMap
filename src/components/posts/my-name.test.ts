// Asking for the member's name while the finger is still down (docs/specs/network-3-posts, C4).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askName, takeName } from './my-name';

const fetched = vi.fn<() => Promise<Response>>();
beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
});
afterEach(async () => {
  // Nothing of one test is left for the next.
  fetched.mockResolvedValue(new Response('{}'));
  await takeName();
  vi.unstubAllGlobals();
});
const name = (displayName: string) => new Response(JSON.stringify({ displayName }), { status: 200 });

describe('the name asked for ahead of time', () => {
  it('is not asked for again by the one who comes for it, and serves one', async () => {
    fetched.mockResolvedValueOnce(name('আলো')).mockResolvedValueOnce(name('মিতা'));
    askName();
    askName();
    expect(await (await takeName()).json()).toEqual({ displayName: 'আলো' });
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(await (await takeName()).json()).toEqual({ displayName: 'মিতা' });
  });

  it('that nobody has is not kept: with a passkey somebody is signed in three seconds later', async () => {
    fetched.mockResolvedValueOnce(new Response('{}', { status: 401 })).mockResolvedValueOnce(name('আলো'));
    askName();
    await Promise.resolve();
    expect((await takeName()).status).toBe(200);
  });

  it('that could not be had is asked for again', async () => {
    fetched.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(name('আলো'));
    askName();
    await Promise.resolve();
    expect((await takeName()).status).toBe(200);
  });
});
