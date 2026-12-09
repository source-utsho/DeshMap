'use client';

// Parts of the map's sheet that are code of their own, so they stay out of the country view's
// first load (docs/DESIGN.md "Performance budget": 170 KB of JS on the map route). Imported
// directly, Turbopack put them in the same chunks as the feed and the shell, and the merged app
// went over the budget. A dynamic import in the server component (HomeSheet) did not split them;
// one in a client module does.
//
// - A place's follow and share buttons: loaded, and still rendered on the server, when a place's
//   sheet shows them.
// - The following bell: it reads the follows kept on this device, so the server renders nothing
//   for it anyway; it loads after the page has started.

import dynamic from 'next/dynamic';

export const FollowButton = dynamic(() => import('@/components/follow/FollowButton').then((m) => m.FollowButton));
export const ShareButton = dynamic(() => import('@/components/share/ShareButton').then((m) => m.ShareButton));
export const FollowingLink = dynamic(() => import('@/components/follow/FollowingLink').then((m) => m.FollowingLink), { ssr: false });
