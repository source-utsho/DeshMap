import { describe, expect, it } from 'vitest';
import { signupNotices, transportKind, type SignupCounts } from './counts';

const counts = (over: Partial<SignupCounts> = {}): SignupCounts => ({
  accounts: { mobile: { today: 0, total: 0 }, email: { today: 0, total: 0 }, facebook: { today: 0, total: 0 }, passkey: { today: 0, total: 0 } },
  sends: [],
  stops: [
    { way: 'mobile', transport: 'alphasms', sentToday: 2, max: 5000, stopped: false },
    { way: 'email', transport: 'postmark', sentToday: 0, max: 20000, stopped: false },
  ],
  preview: [],
  troubles: [],
  ...over,
});

describe('transportKind', () => {
  it('tells a sender that sends out from the preview and test ones', () => {
    expect(transportKind('screen')).toBe('preview');
    expect(transportKind('file')).toBe('test');
    expect(transportKind('postmark')).toBe('real');
    expect(transportKind('alphasms')).toBe('real');
  });
});

describe('signupNotices', () => {
  it('says nothing when every way sends out and none is stopped', () => {
    expect(signupNotices(counts())).toEqual([]);
  });

  it('warns first that codes are shown on screen, for those ways', () => {
    const n = signupNotices(counts({ preview: ['mobile'], stops: [{ way: 'mobile', transport: 'screen', sentToday: 9, max: 9, stopped: true }] }));
    expect(n[0]).toEqual({ kind: 'preview', ways: ['mobile'] });
    expect(n).toContainEqual({ kind: 'stopped', way: 'mobile', max: 9 });
  });

  it('names each way whose daily stop is reached, also a way set to 0', () => {
    const n = signupNotices(
      counts({
        stops: [
          { way: 'mobile', transport: 'alphasms', sentToday: 5000, max: 5000, stopped: true },
          { way: 'email', transport: 'postmark', sentToday: 0, max: 0, stopped: true },
        ],
      }),
    );
    expect(n).toEqual([
      { kind: 'stopped', way: 'mobile', max: 5000 },
      { kind: 'stopped', way: 'email', max: 0 },
    ]);
  });

  it('passes on what a sender reported, when the store has it', () => {
    const n = signupNotices(counts({ troubles: [{ way: 'mobile', transport: 'alphasms', reason: 'low_balance', count: 3 }] }));
    expect(n).toEqual([{ kind: 'trouble', way: 'mobile', reason: 'low_balance', count: 3 }]);
  });
});
