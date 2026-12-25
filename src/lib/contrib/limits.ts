// Rate limits of this feature (src/lib/http/rate-limit.ts; bucket names in docs/ARCHITECTURE.md).
// Per IP first (before any other work, so a flood costs one upsert per request), then per device
// identity. Generous for a person on a site visit, tight for a script.

import type { RateLimitRule } from '../http/rate-limit';

type Rule = Omit<RateLimitRule, 'key'>;

export const LIMITS = {
  /** Sending a pin, a photo set or a report. */
  contribIp: { bucket: 'contrib:ip', limit: 30, windowSec: 3600 },
  contribIdentity: { bucket: 'contrib:identity', limit: 12, windowSec: 3600 },
  contribIdentityDay: { bucket: 'contrib:identity:day', limit: 40, windowSec: 86_400 },
  /** Uploading one photo (four per set, and a retry or two). */
  uploadIp: { bucket: 'media:upload:ip', limit: 60, windowSec: 3600 },
  uploadIdentity: { bucket: 'media:upload:identity', limit: 30, windowSec: 3600 },
  /** Reading photos: a page shows a handful; the browser keeps approved ones for a year. */
  mediaIp: { bucket: 'media:ip', limit: 1200, windowSec: 600 },
  /** Passkey ceremonies, sign-out, passkey changes. */
  authIp: { bucket: 'auth:ip', limit: 40, windowSec: 600 },
  /** Guessing the moderation key: a handful of tries per quarter hour. */
  adminSignInIp: { bucket: 'admin:signin:ip', limit: 8, windowSec: 900 },
  /** A signed-in moderator's actions. */
  adminIp: { bucket: 'admin:ip', limit: 600, windowSec: 600 },
  /** Asking for a sign-up code (network step 2, SPEC B11): per network address, in the route. */
  codeIp: { bucket: 'code:ip', limit: 10, windowSec: 3600 },
  /** Checking a code, per network address; wrong codes are also counted on the code itself. */
  codeCheckIp: { bucket: 'code:check:ip', limit: 30, windowSec: 600 },
  /** Codes sent to one address or number (key: its mark), in src/lib/auth/code.ts. */
  codeMark: { bucket: 'code:mark', limit: 3, windowSec: 900 },
  codeMarkDay: { bucket: 'code:mark:day', limit: 8, windowSec: 86_400 },
  /** A Facebook sign-in's state is good for one return (a copied callback is refused); keyed by the state. */
  facebookState: { bucket: 'facebook:state', limit: 1, windowSec: 86_400 },
  /**
   * A member's position (network step 2, B30-B32): per account (key: the account id, never a
   * coordinate), a fix a minute at most with room to spare; per network address looser, because a
   * mobile operator puts many phones behind one address.
   */
  posAccount: { bucket: 'pos:acct', limit: 90, windowSec: 3600 },
  posIp: { bucket: 'pos:ip', limit: 600, windowSec: 3600 },
  /**
   * Adding and removing a member's ways (B18), per account (key: the account id), on top of the
   * per-address limit: one bucket for both, enough to add five ways and remove some, too few to walk
   * addresses past an account from many networks. Only adds that got past the code and removes are
   * counted (POST /api/auth/way/add gives the hit back otherwise; wrong codes are capped per code),
   * so failed tries never stop a member removing a way (C15 item 32).
   */
  wayAccount: { bucket: 'way:acct', limit: 20, windowSec: 3600 },
  /**
   * Posts (network step 3, docs/specs/network-3-posts/PLAN.md §4), per network address: loose,
   * because a mobile operator puts many phones behind one. What one member may do in a day is a
   * setting of the owner's instead (src/lib/posts/settings.ts). Requests for removal or a blur share
   * `contribIp` (C45), and a moderator's acts `adminIp`.
   */
  postsIp: { bucket: 'posts:ip', limit: 60, windowSec: 3600 },
  /**
   * Posts deleted by one member (key: the account id): as many as one network address may send. A
   * bucket of its own, so a member at the limit of posting can still delete.
   */
  postsDeleteAccount: { bucket: 'posts:acct:delete', limit: 60, windowSec: 3600 },
  /** Uploading a photo for a post, as today's upload: per network address, and per member (key: the account id). */
  postPhotoIp: { bucket: 'posts:photo:ip', limit: 60, windowSec: 3600 },
  postPhotoAccount: { bucket: 'posts:photo:acct', limit: 30, windowSec: 3600 },
  /** Blurring a photo of one's own (C17): buckets apart, so that no number of uploads stops anybody from hiding a face. */
  postPhotoBlurIp: { bucket: 'posts:photo:blur:ip', limit: 60, windowSec: 3600 },
  postPhotoBlurAccount: { bucket: 'posts:photo:blur:acct', limit: 30, windowSec: 3600 },
  /**
   * Reading photos of posts. Far more than `mediaIp`: the browser asks again for each photo each time
   * it is shown (`no-cache`, C74), and this is what `postsReadIp` lists of 20 posts show.
   */
  postPhotoReadIp: { bucket: 'posts:photo:read:ip', limit: 6000, windowSec: 600 },
  commentsIp: { bucket: 'comments:ip', limit: 200, windowSec: 3600 },
  /** Comments deleted by one member (key: the account id): in an hour as many as they may write in a day. */
  commentsDeleteAccount: { bucket: 'comments:acct:delete', limit: 100, windowSec: 3600 },
  likesIp: { bucket: 'likes:ip', limit: 600, windowSec: 3600 },
  /** Likes given and taken back by one member (key: the account id). */
  likesAccount: { bucket: 'likes:acct', limit: 300, windowSec: 3600 },
  reportsIp: { bucket: 'reports:ip', limit: 60, windowSec: 3600 },
  /** What "My page" has shown its member: sent once when there is something new on it. */
  noticesIp: { bucket: 'posts:notices:ip', limit: 600, windowSec: 3600 },
  noticesAccount: { bucket: 'posts:notices:acct', limit: 120, windowSec: 3600 },
  /** Reading lists of posts and comments, as the feed (bucket feed:ip). */
  postsReadIp: { bucket: 'posts:read:ip', limit: 200, windowSec: 600 },
} as const satisfies Record<string, Rule>;
