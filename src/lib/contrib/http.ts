// What every state-changing route of this feature does first, and reading an upload with a cap.

import 'server-only';
import { clientIp, ipKey, problem, requireSameOrigin, tooManyRequests } from '../http';
import { rateLimit, type RateLimitRule } from '../http/rate-limit';
import type { PhotoProblem } from './image';

/** Same origin (CSRF), then the per-IP limit. Null when the request may go on. */
export async function guardWrite(request: Request, rule: Omit<RateLimitRule, 'key'>): Promise<Response | null> {
  const refused = requireSameOrigin(request);
  if (refused) return refused;
  return limitByIp(request, rule);
}

export async function limitByIp(request: Request, rule: Omit<RateLimitRule, 'key'>): Promise<Response | null> {
  const limit = await rateLimit({ ...rule, key: ipKey(clientIp(request.headers)) });
  return limit.allowed ? null : tooManyRequests(limit.retryAfterSec);
}

export async function limitByKey(key: string, rule: Omit<RateLimitRule, 'key'>): Promise<Response | null> {
  const limit = await rateLimit({ ...rule, key });
  return limit.allowed ? null : tooManyRequests(limit.retryAfterSec);
}

/** A refusal the page can explain: `code` says which words to show. */
export function refuse(status: number, code: string, detail?: string): Response {
  return problem(status, code, code.replace(/_/g, ' '), detail);
}

const PHOTO_STATUS: Record<PhotoProblem, number> = {
  empty: 400,
  too_big: 413,
  not_an_image: 415,
  unreadable: 422,
  too_small: 422,
  too_many_pixels: 413,
  too_narrow: 422,
  busy: 503,
};

/** The answer to an upload that is no photo we take (PhotoError.problem). */
export const refusePhoto = (problem: PhotoProblem): Response => refuse(PHOTO_STATUS[problem], problem);

/** Sent with a stored photo: an image and nothing else, even if opened on its own. */
export const PHOTO_HEADERS = {
  'content-type': 'image/webp',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  'cross-origin-resource-policy': 'same-origin',
} as const;

/**
 * The request body, read as it streams and abandoned past `max` bytes (null), so a body that
 * claims to be small and is not cannot fill the memory.
 */
export async function readBodyCapped(request: Request, max: number): Promise<Buffer | null> {
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}
