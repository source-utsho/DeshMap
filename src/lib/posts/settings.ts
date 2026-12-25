// The numbers of posts the owner can change without a new build (docs/specs/network-3-posts/PLAN.md
// §2 o): in the settings file, then a restart. The rules page and the Terms read them here too, so
// the number on the screen is the one that is kept to. Named in .env.example.

import 'server-only';
import type { PhotoLimits } from './types';

type Env = Record<string, string | undefined>;

const SETTINGS = {
  /** Posts one member may make in a day, and in an hour (C8). */
  postsPerDay: { name: 'DESHMAP_POSTS_PER_DAY', start: 20 },
  postsPerHour: { name: 'DESHMAP_POSTS_PER_HOUR', start: 6 },
  commentsPerDay: { name: 'DESHMAP_COMMENTS_PER_DAY', start: 100 },
  /** Reports one member may send in a day (C38). */
  reportsPerDay: { name: 'DESHMAP_REPORTS_PER_DAY', start: 20 },
  /** Different members whose reports hide a post until a moderator looks (C35). */
  reportsToHide: { name: 'DESHMAP_REPORTS_TO_HIDE', start: 2 },
  /** Requests for removal or a blur from one device in a day (C45). */
  asksPerDeviceDay: { name: 'DESHMAP_ASKS_PER_DEVICE_DAY', start: 5 },
  /** The roughest position a photo is taken on, in metres, and the oldest, in seconds (C10, C11). */
  photoMaxAccuracyM: { name: 'DESHMAP_PHOTO_MAX_ACCURACY_M', start: 5000 },
  photoMaxAgeSec: { name: 'DESHMAP_PHOTO_MAX_AGE_SEC', start: 60 },
} as const;

export type PostSettings = Record<keyof typeof SETTINGS, number>;

/** A whole number above 0, else the starting one: a slip in the settings file never stops posting or opens it wide. */
function numberOf(raw: string | undefined, start: number): number {
  const text = raw?.trim() ?? '';
  return /^[1-9]\d{0,8}$/.test(text) ? Number(text) : start;
}

export function postSettings(env: Env = process.env): PostSettings {
  return Object.fromEntries(Object.entries(SETTINGS).map(([key, { name, start }]) => [key, numberOf(env[name], start)])) as PostSettings;
}

/** The two that the phone holds the shutter by: handed to it by the page, so that they are the ones the server checks by. */
export function photoLimits(env: Env = process.env): PhotoLimits {
  const { photoMaxAccuracyM, photoMaxAgeSec } = postSettings(env);
  return { maxAccuracyM: photoMaxAccuracyM, maxAgeSec: photoMaxAgeSec };
}
