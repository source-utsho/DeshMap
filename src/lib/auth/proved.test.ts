import { describe, expect, it } from 'vitest';
import { isRealCodeSender, maySignInByProof, provedBy, provedWeakly, takesBack } from './proved';

// How a way was proved (C16 A1, review M1): a code shown on the screen or written to a file proves
// nothing about who holds the address; only a code a real sender carried to it does.
describe('how a way was proved', () => {
  it('only Postmark and Alpha SMS carry a code to the holder of the address', () => {
    expect(isRealCodeSender('postmark')).toBe(true);
    expect(isRealCodeSender('alphasms')).toBe(true);
    for (const t of ['screen', 'file', 'facebook', '', null, undefined, 'POSTMARK']) expect(isRealCodeSender(t)).toBe(false);
  });

  it('a code way proved by screen, file or nothing recorded is only claimed; Facebook proves itself', () => {
    expect(provedWeakly('mobile', 'screen')).toBe(true);
    expect(provedWeakly('email', 'file')).toBe(true);
    expect(provedWeakly('email', null)).toBe(true);
    expect(provedWeakly('mobile', 'alphasms')).toBe(false);
    expect(provedWeakly('email', 'postmark')).toBe(false);
    // Facebook rows made before migration 162 carry null, and Facebook proved them all the same.
    expect(provedWeakly('facebook', null)).toBe(false);
    expect(provedWeakly('facebook', 'facebook')).toBe(false);
  });

  it('a real code takes an address back from a way only claimed, and nothing else does', () => {
    expect(takesBack('mobile', 'screen', 'alphasms')).toBe(true);
    expect(takesBack('mobile', null, 'alphasms')).toBe(true);
    expect(takesBack('email', 'file', 'postmark')).toBe(true);
    expect(takesBack('mobile', 'screen', 'screen')).toBe(false);
    expect(takesBack('email', 'file', 'file')).toBe(false);
    expect(takesBack('mobile', 'alphasms', 'alphasms')).toBe(false);
    expect(takesBack('facebook', null, 'facebook')).toBe(false);
  });

  it('a proof weaker than the way it finds does not sign in to that way (join/finish, way taken)', () => {
    expect(maySignInByProof('mobile', 'alphasms', 'screen')).toBe(false);
    expect(maySignInByProof('email', 'postmark', 'file')).toBe(false);
    expect(maySignInByProof('mobile', 'alphasms', 'alphasms')).toBe(true);
    expect(maySignInByProof('mobile', 'screen', 'screen')).toBe(true);
    expect(maySignInByProof('mobile', 'screen', 'alphasms')).toBe(true);
    expect(maySignInByProof('facebook', null, 'facebook')).toBe(true);
  });

  it('what a proof says it was proved by: a sender word, else screen-grade', () => {
    expect(provedBy('alphasms')).toBe('alphasms');
    expect(provedBy('facebook')).toBe('facebook');
    expect(provedBy(undefined)).toBe('screen');
    expect(provedBy(null)).toBe('screen');
    expect(provedBy('Not A Word')).toBeNull();
    expect(provedBy('x'.repeat(17))).toBeNull();
    expect(provedBy(7)).toBeNull();
  });
});
