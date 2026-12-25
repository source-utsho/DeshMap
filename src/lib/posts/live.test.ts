import { describe, expect, it } from 'vitest';
import { postsLive } from './live';

// Everything the step needs: the three switches, and a way to join (here the preview's sender, which
// shows the code on the screen). Every value is made up.
const ON = {
  DESHMAP_NET_POSTS: 'on',
  DESHMAP_NET_PAGES_FEED: 'on',
  DESHMAP_NET_SIGNUP: 'on',
  DESHMAP_CONTACT_KEY: 'ab'.repeat(32),
  DESHMAP_SMS_TRANSPORT: 'screen',
  DESHMAP_PREVIEW_KEY: 'made-up',
};

describe('postsLive', () => {
  it('is on with the switches of all three steps on and a way to join', () => {
    expect(postsLive(ON)).toBe(true);
  });

  it.each(['DESHMAP_NET_POSTS', 'DESHMAP_NET_PAGES_FEED', 'DESHMAP_NET_SIGNUP'])('is off when %s is not on', (name) => {
    for (const value of ['off', 'ON', '1', '', undefined]) expect(postsLive({ ...ON, [name]: value }), String(value)).toBe(false);
  });

  it('is off when nobody can join: sign-up is on and no way is set up', () => {
    expect(postsLive({ ...ON, DESHMAP_SMS_TRANSPORT: undefined })).toBe(false);
    expect(postsLive({ ...ON, DESHMAP_CONTACT_KEY: undefined })).toBe(false);
  });

  it('answers for the settings passed in, and for the process’s own only when none are', () => {
    const before = { ...process.env };
    try {
      Object.assign(process.env, ON);
      expect(postsLive()).toBe(true);
      expect(postsLive({})).toBe(false);
      expect(postsLive({ ...ON, DESHMAP_CONTACT_KEY: undefined })).toBe(false);
      process.env.DESHMAP_NET_POSTS = 'off';
      expect(postsLive()).toBe(false);
    } finally {
      for (const name of Object.keys(ON)) {
        if (before[name] === undefined) delete process.env[name];
        else process.env[name] = before[name];
      }
    }
  });
});
