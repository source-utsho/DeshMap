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
import { partOr } from '@/components/ui/lazy-part';

const loadFollowButton = () => import('@/components/follow/FollowButton');
const loadShareButton = () => import('@/components/share/ShareButton');

// Each loader is wrapped by partOr: code that cannot be fetched (offline, never saved) leaves the
// part out with a toast instead of taking the whole map down (review round 3).
export const FollowButton = dynamic(partOr(() => loadFollowButton().then((m) => m.FollowButton)));
export const ShareButton = dynamic(partOr(() => loadShareButton().then((m) => m.ShareButton)));
const loadNearMeCard = () => import('./NearMeCard');
export const NearMeCard = dynamic(partOr(() => loadNearMeCard().then((m) => m.NearMeCard)), { ssr: false });
// - The hand-off of focus to the sheet's heading when the view changes under the keyboard.
export const SheetFocus = dynamic(partOr(() => import('./SheetFocus').then((m) => m.SheetFocus)), { ssr: false });
export const FollowingLink = dynamic(partOr(() => import('@/components/follow/FollowingLink').then((m) => m.FollowingLink)), { ssr: false });

// - The theme switch: at the foot of the country's sheet, out of sight when the page opens; its
//   code (three icons, the theme store) waits for the page to start (review round 3: the error
//   pages' boundary took the map route over its budget). A box of its size stands in meanwhile.
export const ThemeSwitch = dynamic(partOr(() => import('@/components/ui/ThemeSwitch').then((m) => m.ThemeSwitch)), {
  ssr: false,
  loading: () => <span aria-hidden className="inline-block h-[3.25rem] w-64 rounded-full bg-surface-2" />,
});

export function preloadPlaceActions(): void {
  const quiet = () => {};
  loadFollowButton().catch(quiet);
  loadShareButton().catch(quiet);
  loadNearMeCard().catch(quiet);
}
