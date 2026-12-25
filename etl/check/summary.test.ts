import { describe, expect, it } from 'vitest';
import { summarise } from './summary';

describe('summarise', () => {
  const ok = { name: 'a', ok: true };
  const bad = { name: 'b', ok: false };
  const notice = { name: 'ABOUT-HERE (gate closed, not blocking): x: 1', ok: false, notice: true };

  it('counts notices apart: neither passed nor failed', () => {
    expect(summarise([ok, notice, ok])).toEqual({ failed: 0, notices: [notice.name], line: '2 passed, 0 failed, 1 ABOUT-HERE not blocking' });
  });

  it('a failed check still fails beside a notice', () => {
    expect(summarise([ok, notice, bad])).toMatchObject({ failed: 1, line: '1 passed, 1 failed, 1 ABOUT-HERE not blocking' });
  });

  it('says so when there is none', () => {
    expect(summarise([ok])).toEqual({ failed: 0, notices: [], line: '1 passed, 0 failed, 0 ABOUT-HERE not blocking' });
  });
});
