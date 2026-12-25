import { afterEach, describe, expect, it, vi } from 'vitest';
import { POSITION_EVENT, sayPosition, type PositionSaid } from './position-said';

// C18 item 1: the controls tell each other what happened to the stored position, never the position.
describe('sayPosition', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says only which control and what happened, and when', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const heard: PositionSaid[] = [];
    target.addEventListener(POSITION_EVENT, (e) => heard.push((e as CustomEvent<PositionSaid>).detail));
    sayPosition('stored', 'where');
    sayPosition('deleted', 'row');
    expect(heard.map((h) => [h.state, h.from])).toEqual([
      ['stored', 'where'],
      ['deleted', 'row'],
    ]);
    for (const h of heard) expect(Object.keys(h).sort()).toEqual(['at', 'from', 'state']);
  });

  it('does nothing where there is no window (server render)', () => {
    expect(() => sayPosition('stored', 'here')).not.toThrow();
  });
});
