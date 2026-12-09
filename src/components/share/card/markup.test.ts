import { describe, expect, it } from 'vitest';
import { escapeXml, firstWords, hashOf, keepAmountTogether, words } from './markup';

describe('card markup', () => {
  it('escapes what XML would read as markup', () => {
    expect(escapeXml(`M/S "Rahman" & Sons <JV> it's`)).toBe('M/S &quot;Rahman&quot; &amp; Sons &lt;JV&gt; it&#39;s');
  });

  it('keeps an amount on one line', () => {
    expect(keepAmountTogether('৳ ৬২.৮ লাখ')).toBe('৳ ৬২.৮ লাখ');
    expect(keepAmountTogether('Tk 2.3 lakh crore and more')).toBe('Tk 2.3 lakh crore and more');
    expect(keepAmountTogether('Tk 500')).toBe('Tk 500');
    expect(keepAmountTogether('no money here')).toBe('no money here');
  });

  it('shortens by whole words, never inside one', () => {
    expect(words('  কাপাসিয়া উপজেলায়   রাস্তার কাজ ')).toEqual(['কাপাসিয়া', 'উপজেলায়', 'রাস্তার', 'কাজ']);
    expect(firstWords('কাপাসিয়া উপজেলায় রাস্তার কাজ', 2)).toBe('কাপাসিয়া উপজেলায়…');
    expect(firstWords('Road, bridge and culvert', 1)).toBe('Road…');
    expect(firstWords('কাজ', 5)).toBe('কাজ');
  });

  it('hashes the same content the same way and different content differently', () => {
    expect(hashOf({ a: 1, b: 'কাজ' })).toBe(hashOf({ a: 1, b: 'কাজ' }));
    expect(hashOf({ a: 1 })).not.toBe(hashOf({ a: 2 }));
    expect(hashOf('x')).toMatch(/^[0-9a-z]+$/);
  });
});
