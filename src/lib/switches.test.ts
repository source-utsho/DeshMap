import { describe, expect, it } from 'vitest';
import { netPagesFeed, netPosts, netSignup } from './switches';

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

describe('netPosts', () => {
  it('is on only for the exact word "on"', () => {
    expect(netPosts({ DESHMAP_NET_POSTS: 'on' })).toBe(true);
  });

  it('is off when unset, empty, or anything else', () => {
    for (const value of [undefined, '', 'ON', 'On', ' on', 'on ', '1', 'true', 'yes', 'off']) {
      expect(netPosts({ DESHMAP_NET_POSTS: value }), String(value)).toBe(false);
    }
    expect(netPosts({})).toBe(false);
  });

  it('does not follow the switches of steps 1 and 2', () => {
    expect(netPosts({ DESHMAP_NET_PAGES_FEED: 'on', DESHMAP_NET_SIGNUP: 'on' })).toBe(false);
  });

  it('reads the process settings by default', () => {
    const before = process.env.DESHMAP_NET_POSTS;
    try {
      delete process.env.DESHMAP_NET_POSTS;
      expect(netPosts()).toBe(false);
      process.env.DESHMAP_NET_POSTS = 'on';
      expect(netPosts()).toBe(true);
    } finally {
      if (before === undefined) delete process.env.DESHMAP_NET_POSTS;
      else process.env.DESHMAP_NET_POSTS = before;
    }
  });
});
