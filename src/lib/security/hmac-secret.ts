// The key for the site's small signed values that are not sessions: sealed feed cursors and the
// hashed rate-limit keys. With a public fallback anyone could forge a cursor or test a guessed IP
// against its hash, so production refuses to run without DESHMAP_SESSION_KEY (fails closed); only
// a developer's machine and the tests get the fallback.

const DEV_ONLY = 'deshmap-dev-only';

export function hmacSecret(env: Record<string, string | undefined> = process.env): string {
  const key = env.DESHMAP_SESSION_KEY;
  if (key) return key;
  if (env.NODE_ENV === 'production') throw new Error('DESHMAP_SESSION_KEY is not set: refusing to sign with a public key in production');
  return DEV_ONLY;
}
