// Switches for work that ships in several cards and goes live at once (docs/FACTORY.md §0: a step
// of more than one card stays behind a switch that is off until its walk has passed). Read on the
// server only, at request time, so turning one on is a settings change and a restart, not a build.

import 'server-only';

type Env = Record<string, string | undefined>;

/**
 * Network step 1, pages and feed (docs/specs/network-1-pages-feed): the Now feed, its API, the
 * page headers. On only for the exact word "on", so a typo leaves the site as it was.
 */
export function netPagesFeed(env: Env = process.env): boolean {
  return env.DESHMAP_NET_PAGES_FEED === 'on';
}

/**
 * Network step 2, sign-up by email, mobile number or Facebook (docs/specs/network-2-sign-up): the
 * new auth addresses, the Join sheet, the area, the member's position. On only for the exact word
 * "on". Screens ask signupLive() (src/lib/auth/send), which also needs a way to be set up.
 */
export function netSignup(env: Env = process.env): boolean {
  return env.DESHMAP_NET_SIGNUP === 'on';
}

/**
 * Network step 3, posts (docs/specs/network-3-posts): people post, comment and like on the pages.
 * On only for the exact word "on". Screens and routes never ask this one: they ask postsLive()
 * (src/lib/posts/live.ts), which also needs steps 1 and 2 to be on.
 */
export function netPosts(env: Env = process.env): boolean {
  return env.DESHMAP_NET_POSTS === 'on';
}

/**
 * "About here" markers (docs/specs/about-here): the tile layer, the legend row, the work page's and
 * the story's words, the counts. On only for the exact word "on". The gate `agent_site_about` must be
 * open as well: ask aboutSource() (src/lib/data/about.ts), which reads both.
 */
export function aboutHere(env: Env = process.env): boolean {
  return env.DESHMAP_ABOUT_HERE === 'on';
}
