import { describe, expect, it } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import { slot, splitSlots } from './slots';

describe('slots', () => {
  it('cuts a filled sentence around its slots', () => {
    expect(splitSlots(`In 2019 ${slot('office')} held ${slot('share')}.`)).toEqual([
      { text: 'In 2019 ' },
      { slot: 'office' },
      { text: ' held ' },
      { slot: 'share' },
      { text: '.' },
    ]);
    expect(splitSlots(slot('a'))).toEqual([{ slot: 'a' }]);
    expect(splitSlots('plain')).toEqual([{ text: 'plain' }]);
  });

  it('survives the translator, in both languages', () => {
    for (const lang of ['bn', 'en'] as const) {
      const text = translator(lang)('firm.dominant.fact', { year: 'Y', office: slot('office'), share: '67%', firmContracts: 4, officeContracts: 8 });
      expect(splitSlots(text).filter((p) => 'slot' in p)).toEqual([{ slot: 'office' }]);
    }
  });
});
