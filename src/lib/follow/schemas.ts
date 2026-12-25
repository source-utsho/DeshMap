// Request bodies of /api/follow and /api/follow/updates, validated with zod on the server. Ids are
// put in their canonical form (src/lib/follow/types.ts normaliseFollowId); an id that is not one of
// its kind fails the request.

import { z } from 'zod';
import { MAX_UPDATE_ITEMS } from './api';
import { FOLLOW_KINDS, MAX_FOLLOWS, normaliseFollowId } from './types';
import { MAX_TRACKED } from './watch';

const isoDate = z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v)), 'not a date');

export const followOpSchema = z
  .object({ op: z.enum(['add', 'remove']), kind: z.enum(FOLLOW_KINDS), id: z.string().max(64), at: isoDate, resend: z.literal(true).optional() })
  .transform((value, ctx) => {
    const id = normaliseFollowId(value.kind, value.id);
    if (!id) {
      ctx.issues.push({ code: 'custom', message: `not a ${value.kind} id`, input: value.id, path: ['id'] });
      return z.NEVER;
    }
    return { ...value, id };
  });

export const followOpsSchema = z.object({ ops: z.array(followOpSchema).min(1).max(MAX_FOLLOWS * 2) });

export const updatesItemSchema = z
  .object({
    kind: z.enum(FOLLOW_KINDS),
    id: z.string().max(64),
    since: isoDate,
    seen: z.array(z.string().max(64)).max(MAX_TRACKED).nullish(),
  })
  .transform((value, ctx) => {
    const id = normaliseFollowId(value.kind, value.id);
    if (!id) {
      ctx.issues.push({ code: 'custom', message: `not a ${value.kind} id`, input: value.id, path: ['id'] });
      return z.NEVER;
    }
    return { ...value, id };
  });

export const updatesSchema = z.object({ items: z.array(updatesItemSchema).max(MAX_UPDATE_ITEMS) });
