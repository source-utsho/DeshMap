import { describe, expect, it } from 'vitest';
import { legalParts } from './text';

describe('legalParts', () => {
  it('keeps plain text whole', () => {
    expect(legalParts('No marks here.')).toEqual([{ kind: 'text', text: 'No marks here.' }]);
    expect(legalParts('')).toEqual([]);
  });

  it('reads bold and links to the site’s own pages', () => {
    expect(legalParts('Use the [corrections page](/corrections) and choose **Something else**.')).toEqual([
      { kind: 'text', text: 'Use the ' },
      { kind: 'link', text: 'corrections page', href: '/corrections' },
      { kind: 'text', text: ' and choose ' },
      { kind: 'bold', text: 'Something else' },
      { kind: 'text', text: '.' },
    ]);
    expect(legalParts('[খোলা তথ্য](/data#licences)')).toEqual([{ kind: 'link', text: 'খোলা তথ্য', href: '/data#licences' }]);
  });

  it('never makes a link out of another site’s address', () => {
    expect(legalParts('[x](https://example.com)')).toEqual([{ kind: 'text', text: '[x](https://example.com)' }]);
    expect(legalParts('see [x](//example.com).')).toEqual([{ kind: 'text', text: 'see [x](//example.com).' }]);
    expect(legalParts('[x](javascript:alert(1))')).toEqual([{ kind: 'text', text: '[x](javascript:alert(1))' }]);
  });
});
