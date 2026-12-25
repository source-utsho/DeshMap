'use client';

// "My posts and comments" as code of its own: only a member's "My page" with posts on loads it, and the page
// is as light as before for everybody else (e2e/net2-me-budget.spec.ts). Drawn on the server like the
// rest of the page, so the list is in the HTML and nothing flashes empty while its code arrives.

import dynamic from 'next/dynamic';

export const MyPosts = dynamic(() => import('./MyPosts').then((m) => m.MyPosts));
