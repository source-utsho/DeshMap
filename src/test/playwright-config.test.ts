// What an end-to-end run switches on, which tests it takes and which database it refuses
// (playwright.config.ts). A run with posts on posts, reports and removes, so this is tested like code.

import type { PlaywrightTestConfig } from '@playwright/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { postsLive } from '@/lib/posts/live';
import { netPagesFeed, netSignup } from '@/lib/switches';

const SCRATCH = 'postgres://somebody:x@127.0.0.1:5432/deshmap_scratch';
/** What the file reads, or makes up when it is not set. */
const READ = ['E2E_NET1', 'E2E_NET2', 'E2E_NET3', 'E2E_POSTS', 'E2E_PROD', 'E2E_CONTACT_KEY', 'E2E_OUTBOX_DIR', 'E2E_FB_PORT', 'E2E_FB_APP_ID', 'E2E_FB_APP_SECRET'];

/** The configuration of a run with these flags, and what the server it starts would answer. */
async function run(flags: Partial<Record<string, string>>, database: string | undefined = SCRATCH) {
  vi.resetModules();
  for (const name of READ) vi.stubEnv(name, flags[name] ?? '');
  vi.stubEnv('E2E_PORT', '3299'); // not the deployed site's port, which it refuses while that runs
  vi.stubEnv('DATABASE_URL', database);
  const { default: config } = (await import('../../playwright.config')) as { default: PlaywrightTestConfig };
  const servers = [config.webServer ?? []].flat();
  const env = servers.find((s) => s.url?.endsWith('/api/health'))!.env!;
  const some = (patterns: PlaywrightTestConfig['testMatch'], file: string) => [patterns ?? []].flat().some((p) => (p as RegExp).test(file));
  return {
    server: { feed: netPagesFeed(env), signup: netSignup(env), posts: postsLive(env) },
    fakeFacebook: servers.some((s) => s.command.includes('fake-facebook')),
    fakeCamera: config.use!.launchOptions!.args!.includes('--use-fake-device-for-media-stream'),
    takes: ['home', 'net1-off', 'net1-feed', 'net2-off', 'net2-join', 'net3-off', 'net3-layout'].filter((name) => {
      const file = `/somewhere/e2e/${name}.spec.ts`;
      return (config.testMatch === undefined || some(config.testMatch, file)) && !some(config.testIgnore, file);
    }),
  };
}

afterEach(() => vi.unstubAllEnvs());

describe('what a run switches on, and what it takes', () => {
  const off = { fakeCamera: false };
  const ALL_OFF = ['home', 'net1-off', 'net2-off', 'net3-off'];
  it.each([
    ['nothing given', {}, { ...off, server: { feed: false, signup: false, posts: false }, fakeFacebook: false, takes: ALL_OFF }],
    ['step 1', { E2E_NET1: '1' }, { ...off, server: { feed: true, signup: false, posts: false }, fakeFacebook: false, takes: ['net1-feed'] }],
    ['step 2', { E2E_NET2: '1' }, { ...off, server: { feed: true, signup: true, posts: false }, fakeFacebook: true, takes: ['net2-join', 'net3-off'] }],
    ['step 3', { E2E_NET3: '1' }, { fakeCamera: true, server: { feed: true, signup: true, posts: true }, fakeFacebook: true, takes: ['net3-layout'] }],
    ['step 1 with posts on', { E2E_NET1: '1', E2E_POSTS: 'on' }, { ...off, server: { feed: true, signup: true, posts: true }, fakeFacebook: true, takes: ['net1-feed'] }],
    ['step 2 with posts on', { E2E_NET2: '1', E2E_POSTS: 'on' }, { ...off, server: { feed: true, signup: true, posts: true }, fakeFacebook: true, takes: ['net2-join'] }],
    // The switch of posts alone: it does nothing without steps 1 and 2 (C70).
    ['posts on by itself', { E2E_POSTS: 'on' }, { ...off, server: { feed: false, signup: false, posts: false }, fakeFacebook: false, takes: ALL_OFF }],
  ])('%s', async (_name, flags, expected) => {
    expect(await run(flags)).toEqual(expected);
  });
});

describe('with posts on', () => {
  const LIVE = ['postgres://deshmap:x@127.0.0.1:5432/deshmap', 'postgres://deshmap:x@127.0.0.1:5432/deshmap?sslmode=disable', 'postgres://deshmap:x@127.0.0.1:5432/%64eshmap'];
  // Without a name postgres takes the user's.
  const NAMELESS = ['postgres://deshmap:x@127.0.0.1:5432', 'postgres://deshmap:x@127.0.0.1:5432/', 'not an address', ''];

  it.each([{ E2E_NET3: '1' }, { E2E_POSTS: 'on' }, { E2E_NET1: '1', E2E_POSTS: 'on' }, { E2E_NET2: '1', E2E_POSTS: 'on' }])('%j: refuses the live database, and one it cannot name, in one line that says what to do', async (flags) => {
    for (const url of [...LIVE, ...NAMELESS]) {
      const refusal = await run(flags, url).then(
        () => 'taken',
        (error: Error) => error.message,
      );
      expect(refusal, url).toMatch(/^[^\n]*scripts\/x4-scratch-db\.sh[^\n]*$/);
    }
  });

  it('says nothing about the database of the other runs', async () => {
    for (const flags of [{}, { E2E_NET1: '1' }, { E2E_NET2: '1' }]) await expect(run(flags, LIVE[0])).resolves.toBeDefined();
  });
});
