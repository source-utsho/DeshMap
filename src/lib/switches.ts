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
