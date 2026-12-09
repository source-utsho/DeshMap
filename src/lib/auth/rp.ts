// Who DeshMap is to a passkey (the WebAuthn "relying party"): its domain and origin. Pure.

import { siteOrigin } from '../http';

export interface RelyingParty {
  /** The domain a passkey is bound to: the site's host name, without port. */
  id: string;
  /** The exact origin the browser must report (scheme, host and port). */
  origin: string;
  /** What a phone shows in its passkey list. */
  name: string;
}

export const RP_NAME = 'DeshMap';

/**
 * DESHMAP_ORIGIN when set (production: passkeys must stay bound to the public domain whatever host
 * header a request carries), else the host the request came to (development). Browsers refuse an
 * IP address as a passkey's domain: develop on http://localhost:<port>, not 127.0.0.1.
 */
export function relyingParty(request: Request, configured = process.env.DESHMAP_ORIGIN): RelyingParty {
  const origin = siteOrigin(request, configured);
  return { id: new URL(origin).hostname, origin, name: RP_NAME };
}

/** Cookies are marked Secure when the site is served over https. */
export function secureCookies(configured = process.env.DESHMAP_ORIGIN): boolean {
  return configured ? configured.startsWith('https:') : process.env.NODE_ENV === 'production';
}
