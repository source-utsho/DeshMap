'use client';

// Parts of the map's sheet that are code of their own, so they stay out of the country view's
// first load (docs/DESIGN.md "Performance budget": 170 KB of JS on the map route). Imported
// directly, Turbopack put them in the same chunks as the feed and the shell, and the merged app
// went over the budget. A dynamic import in the server component (HomeSheet) did not split them;
// one in a client module does.
//
// - A place's follow and share buttons: rendered on the server when a place's sheet shows them,
//   and fetched once the page is idle (preloadPlaceActions, from HomeShell), so a place tapped on
//   the map never waits for their code (node_modules/next/dist/docs/app/guides/lazy-loading.md,
//   "Preloading before interaction": one loader shared by the preload and next/dynamic).
// - The near-me card: shown only after "near me" (client state), so never server-rendered.
// - The following bell: it reads the follows kept on this device, so the server renders nothing
//   for it anyway; it loads after the page has started.

import dynamic from 'next/dynamic';

const loadFollowButton = () => import('@/components/follow/FollowButton');
const loadShareButton = () => import('@/components/share/ShareButton');

export const FollowButton = dynamic(() => loadFollowButton().then((m) => m.FollowButton));
export const ShareButton = dynamic(() => loadShareButton().then((m) => m.ShareButton));
const loadNearMeCard = () => import('./NearMeCard');
export const NearMeCard = dynamic(() => loadNearMeCard().then((m) => m.NearMeCard), { ssr: false });
export const FollowingLink = dynamic(() => import('@/components/follow/FollowingLink').then((m) => m.FollowingLink), { ssr: false });

export function preloadPlaceActions(): void {
  void loadFollowButton();
  void loadShareButton();
  void loadNearMeCard();
}
