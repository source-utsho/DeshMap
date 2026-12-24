// Office follows (network step 1) have no alerts yet (docs/specs/network-1-pages-feed/SPEC.md §6:
// push for offices comes in step 5). A device that follows an office must get no push for it and
// must not trip the job.

import { describe, expect, it } from 'vitest';
import { buildDigest } from '../../src/lib/push/digest';
import { ALERT_KINDS, alertTargets, digestTarget } from './alerts';

const empty = { places: new Map(), firms: new Map(), works: new Map() };

describe('alerts skip office follows', () => {
  it('watches places, works and firms only', () => {
    expect([...ALERT_KINDS].sort()).toEqual(['firm', 'place', 'work']);
  });

  it('an office follow is not a target to watch; the others are, once each', () => {
    const targets = alertTargets([
      { kind: 'office', target_id: '42' },
      { kind: 'place', target_id: 'U-166' },
      { kind: 'place', target_id: 'U-166' },
      { kind: 'firm', target_id: '7' },
      { kind: 'work', target_id: 'T-9' },
      { kind: 'office', target_id: '43' },
    ]);
    expect(targets).toEqual([
      { kind: 'place', targetId: 'U-166' },
      { kind: 'firm', targetId: '7' },
      { kind: 'work', targetId: 'T-9' },
    ]);
  });

  it('an office has no digest target and no digest', () => {
    expect(digestTarget('office', '42', empty)).toBeNull();
    const message = buildDigest(
      { kind: 'office', targetId: '42', nameBn: 'অফিস', nameEn: 'Office', path: '/office/42' },
      [{ event: 'new_tender', itemId: 'tender:1', detail: { headlineBn: 'কাজ', headlineEn: 'Work' } }],
      'bn',
    );
    expect(message).toBeNull();
  });
});
