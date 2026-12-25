// Whether posts exist on this server. The first line of every address and screen of network step 3
// (docs/specs/network-3-posts/PLAN.md §5): `if (!postsLive()) return notFound();`.

import 'server-only';
import { signupLive, type Env } from '../auth/send';
import { netPagesFeed, netPosts } from '../switches';

/**
 * On only while its own switch and those of steps 1 and 2 are on and there is a way to join: posts
 * stand on the pages of step 1 under the names of step 2 (C70).
 */
export function postsLive(env: Env = process.env): boolean {
  return netPosts(env) && netPagesFeed(env) && signupLive(env);
}
