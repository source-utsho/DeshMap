// The passkey ceremonies, with @simplewebauthn/server (v14). Options go to the browser's
// startRegistration / startAuthentication; their answers come back here to be verified against the
// challenge we stored and the site's own origin and domain.

import 'server-only';
import { randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  type Uint8Array_,
} from '@simplewebauthn/server';
import type { NewPasskey, StoredPasskey } from './accounts';
import type { RelyingParty } from './rp';

/** Long enough to find the fingerprint sensor, short enough that a stale page fails fast. */
const TIMEOUT_MS = 120_000;

/** A random user handle for a new account (what the authenticator stores; never the account id). */
export function newWebauthnUserId(): string {
  return randomBytes(32).toString('base64url');
}

export async function registrationOptions(input: {
  rp: RelyingParty;
  webauthnUserId: string;
  displayName: string;
  exclude: { id: string; transports: string[] }[];
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return generateRegistrationOptions({
    rpName: input.rp.name,
    rpID: input.rp.id,
    userName: input.displayName,
    userDisplayName: input.displayName,
    userID: new Uint8Array(Buffer.from(input.webauthnUserId, 'base64url')),
    timeout: TIMEOUT_MS,
    attestationType: 'none',
    excludeCredentials: input.exclude.map((c) => ({ id: c.id, transports: c.transports })),
    // A passkey: discoverable, so signing in needs no name typed first.
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  });
}

export async function authenticationOptions(rp: RelyingParty): Promise<PublicKeyCredentialRequestOptionsJSON> {
  // No allowCredentials: the phone offers the passkeys it holds for this site.
  return generateAuthenticationOptions({ rpID: rp.id, userVerification: 'preferred', timeout: TIMEOUT_MS });
}

/** The new passkey, or null when the answer does not verify. */
export async function verifyRegistration(response: RegistrationResponseJSON, expectedChallenge: string, rp: RelyingParty): Promise<NewPasskey | null> {
  try {
    const result = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      // Presence is required; verification (PIN, fingerprint) is welcome but a plain security key may lack it.
      requireUserVerification: false,
    });
    if (!result.verified) return null;
    const { credential, credentialDeviceType, credentialBackedUp, aaguid } = result.registrationInfo;
    return {
      credentialId: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports ?? [],
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      aaguid: aaguid ?? null,
    };
  } catch {
    return null;
  }
}

/** The passkey's new counter and backup state, or null when the answer does not verify. */
export async function verifyAuthentication(
  response: AuthenticationResponseJSON,
  expectedChallenge: string,
  rp: RelyingParty,
  passkey: StoredPasskey,
): Promise<{ counter: number; backedUp: boolean } | null> {
  try {
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      credential: { id: passkey.credentialId, publicKey: passkey.publicKey as Uint8Array_, counter: passkey.counter, transports: passkey.transports },
      requireUserVerification: false,
    });
    if (!result.verified) return null;
    return { counter: result.authenticationInfo.newCounter, backedUp: result.authenticationInfo.credentialBackedUp };
  } catch {
    return null;
  }
}
