// The shapes /api/follow, /api/follow/updates and /api/push exchange with the browser. Types only
// (and plain constants): the routes validate with zod, the browser does not carry it.

import type { PlaceRef, WorkCardData } from '../data/types';
import type { StageKey } from '../i18n/glossary';
import type { FollowItem, FollowKind, FollowOp } from './types';

/** GET /api/follow */
export interface FollowListResponse {
  items: FollowItem[];
  /** This device has alerts on (a push subscription is stored for it). */
  alerts: boolean;
  /** This device is signed in: the list belongs to the account. */
  account: boolean;
}

/** POST /api/follow */
export interface FollowOpsRequest {
  ops: FollowOp[];
}
export interface FollowOpsResponse {
  items: FollowItem[];
  refused: number;
}

/** POST /api/follow/updates: what the device has followed and what it saw last time. */
export interface UpdatesRequestItem {
  kind: FollowKind;
  id: string;
  since: string;
  /** Places, firms and offices: the ids shown at the last visit (src/lib/follow/news.ts seenForRequest). */
  seen?: string[] | null;
}
export interface UpdatesRequest {
  items: UpdatesRequestItem[];
}

/** A tender or contract that is news, with the card of its work. */
export interface NewsCard {
  itemId: string;
  card: WorkCardData;
}

export type FollowedNow =
  | {
      kind: 'place';
      id: string;
      found: true;
      place: PlaceRef;
      /** Tenders open now, and whether there are more than were counted (MAX_TRACKED). */
      openTenders: number;
      openCapped: boolean;
      /** Every open tender's record id: what the device keeps as seen. */
      ids: string[];
      newIds: string[];
      /** Cards of the newest few of `newIds`. */
      news: NewsCard[];
    }
  | {
      kind: 'firm';
      id: string;
      found: true;
      firm: { firmId: string; name: string; nContracts: number };
      ids: string[];
      newIds: string[];
      news: NewsCard[];
    }
  | {
      kind: 'office';
      id: string;
      found: true;
      office: { officeId: string; name: string; nWorks: number };
      /** Its tenders and signings of the last 180 days ("tender:<work id>", "signed:<work id>"), newest first. */
      ids: string[];
      newIds: string[];
      /** How many of `newIds` are tenders, and how many signed contracts. */
      newTenders: number;
      newContracts: number;
      news: NewsCard[];
    }
  | {
      kind: 'work';
      id: string;
      found: true;
      card: WorkCardData;
      stage: StageKey;
      /** When the work reached its stage ("YYYY-MM-DD"), if published. */
      stageAt: string | null;
    }
  | { kind: FollowKind; id: string; found: false };

export interface UpdatesResponse {
  /** When the server answered (ISO). */
  at: string;
  items: FollowedNow[];
}

/** GET /api/push */
export interface PushConfigResponse {
  enabled: boolean;
  publicKey: string | null;
  /** Whether this device has a subscription stored (so its list is on the server). */
  subscribed: boolean;
}

/** Cards of news per followed item sent back; the rest is counted. */
export const NEWS_CARDS = 5;
/** Items one request may ask about. */
export const MAX_UPDATE_ITEMS = 200;
