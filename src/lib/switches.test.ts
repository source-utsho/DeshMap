import { describe, expect, it } from 'vitest';
import { netPagesFeed, netSignup } from './switches';

describe('netPagesFeed', () => {
  it('is on only for the exact word "on"', () => {
    expect(netPagesFeed({ DESHMAP_NET_PAGES_FEED: 'on' })).toBe(true);
  });

  it('is off when unset, empty, or anything else', () => {
    for (const value of [undefined, '', 'ON', 'On', ' on', 'on ', '1', 'true', 'yes', 'off']) {
      expect(netPagesFeed({ DESHMAP_NET_PAGES_FEED: value }), String(value)).toBe(false);
    }
    expect(netPagesFeed({})).toBe(false);
  });

  it('reads the process settings by default', () => {
    const before = process.env.DESHMAP_NET_PAGES_FEED;
    try {
      delete process.env.DESHMAP_NET_PAGES_FEED;
      expect(netPagesFeed()).toBe(false);
      process.env.DESHMAP_NET_PAGES_FEED = 'on';
      expect(netPagesFeed()).toBe(true);
    } finally {
      if (before === undefined) delete process.env.DESHMAP_NET_PAGES_FEED;
      else process.env.DESHMAP_NET_PAGES_FEED = before;
    }
  });
});

describe('netSignup', () => {
  it('is on only for the exact word "on"', () => {
    expect(netSignup({ DESHMAP_NET_SIGNUP: 'on' })).toBe(true);
  });

  it('is off when unset, empty, or anything else', () => {
    for (const value of [undefined, '', 'ON', 'On', ' on', 'on ', '1', 'true', 'yes', 'off']) {
      expect(netSignup({ DESHMAP_NET_SIGNUP: value }), String(value)).toBe(false);
    }
    expect(netSignup({})).toBe(false);
  });

  it('does not follow the step 1 switch', () => {
    expect(netSignup({ DESHMAP_NET_PAGES_FEED: 'on' })).toBe(false);
  });

  it('reads the process settings by default', () => {
    const before = process.env.DESHMAP_NET_SIGNUP;
    try {
      delete process.env.DESHMAP_NET_SIGNUP;
      expect(netSignup()).toBe(false);
      process.env.DESHMAP_NET_SIGNUP = 'on';
      expect(netSignup()).toBe(true);
    } finally {
      if (before === undefined) delete process.env.DESHMAP_NET_SIGNUP;
      else process.env.DESHMAP_NET_SIGNUP = before;
    }
  });
});
