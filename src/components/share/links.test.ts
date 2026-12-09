import { describe, expect, it } from 'vitest';
import { facebookUrl, shareUrl, whatsappUrl } from './links';
import { cardPath, isCardKind, shareMetadata } from './metadata';

describe('share links', () => {
  it('shares a work by its own address, other pages by their path, English marked', () => {
    expect(shareUrl('https://deshmap.example/', '/w/P-164451', 'work', 'C-520801', 'bn')).toBe('https://deshmap.example/w/C-520801');
    expect(shareUrl('https://deshmap.example', '/place/gazipur-kapasia', 'place', 'U-166', 'en')).toBe('https://deshmap.example/place/gazipur-kapasia?lang=en');
  });

  it('builds the WhatsApp and Facebook links with everything encoded', () => {
    expect(whatsappUrl('কাপাসিয়া উপজেলায় রাস্তার কাজ & more', 'https://d.example/w/C-1')).toBe(
      `https://wa.me/?text=${encodeURIComponent('কাপাসিয়া উপজেলায় রাস্তার কাজ & more\nhttps://d.example/w/C-1')}`,
    );
    expect(facebookUrl('https://d.example/w/C-1?lang=en')).toBe('https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fd.example%2Fw%2FC-1%3Flang%3Den');
  });
});

describe('share metadata', () => {
  it('names the card image, Bangla by default', () => {
    expect(cardPath('work', 'C-520801')).toBe('/api/card/work/C-520801');
    expect(cardPath('place', 'U-166', 'en')).toBe('/api/card/place/U-166?lang=en');
    expect(isCardKind('firm')).toBe(true);
    expect(isCardKind('admin')).toBe(false);
  });

  it('gives Open Graph and Twitter tags with the 1200×630 card', () => {
    const m = shareMetadata({ kind: 'work', id: 'C-1', title: 'রাস্তার কাজ', description: 'কাপাসিয়া', path: '/w/C-1', lang: 'bn', siteName: 'দেশম্যাপ' });
    expect(m.alternates).toEqual({ canonical: '/w/C-1' });
    expect(m.openGraph).toMatchObject({ type: 'article', locale: 'bn_BD', url: '/w/C-1', images: [{ url: '/api/card/work/C-1', width: 1200, height: 630 }] });
    expect(m.twitter).toMatchObject({ card: 'summary_large_image' });
  });
});
