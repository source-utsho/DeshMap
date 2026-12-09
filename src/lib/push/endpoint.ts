// Which push-service addresses DeshMap will send to. A subscription's endpoint comes from the
// browser, i.e. from whoever sends the request: without this rule anyone could make the worker
// POST to any address (an internal service, someone else's site). Only the push services that
// browsers use are accepted, over https on the standard port.

/** Exact host names, and suffixes (starting with a dot) for services that shard by subdomain. */
const PUSH_SERVICES = [
  'fcm.googleapis.com', // Chrome, Edge (Chromium), Samsung Internet, Opera, Brave on Android
  'android.googleapis.com',
  '.push.services.mozilla.com', // Firefox: updates.push.services.mozilla.com
  '.push.apple.com', // Safari, and home-screen apps on iPhone: web.push.apple.com
  '.notify.windows.com', // Edge on Windows: wns2-*.notify.windows.com
] as const;

function hostAllowed(host: string): boolean {
  return PUSH_SERVICES.some((entry) => (entry.startsWith('.') ? host.endsWith(entry) && host.length > entry.length : host === entry));
}

/**
 * True when `endpoint` is a push service's address. `extra` ("127.0.0.1:43210,…", from
 * DESHMAP_PUSH_TEST_HOSTS) lets tests run a push service of their own, over http too; it is never
 * set in production.
 */
export function isAllowedPushEndpoint(endpoint: unknown, extra: string | undefined = process.env.DESHMAP_PUSH_TEST_HOSTS): boolean {
  if (typeof endpoint !== 'string' || endpoint.length > 1024) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.username || url.password || url.hash) return false;
  const testHosts = (extra ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (testHosts.includes(url.host.toLowerCase()) && (url.protocol === 'http:' || url.protocol === 'https:')) return true;
  if (url.protocol !== 'https:' || (url.port !== '' && url.port !== '443')) return false;
  return hostAllowed(url.hostname.toLowerCase());
}
