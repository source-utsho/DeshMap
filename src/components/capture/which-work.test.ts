import { describe, expect, it } from 'vitest';
import { camera as cameraBn } from '@/lib/i18n/messages/bn/camera';
import { compose as composeBn } from '@/lib/i18n/messages/bn/compose';
import { camera as cameraEn } from '@/lib/i18n/messages/en/camera';
import { compose as composeEn } from '@/lib/i18n/messages/en/compose';
import { aboutSite, closeFix, photoToPin, workPage } from './which-work';

// What is asked of a work by where its photo was taken (docs/specs/network-3-posts, C15, C16). The screen
// is e2e/net3-camera-first.spec.ts.

const AT = { lng: 90.57, lat: 24.12, accuracy: 20 };
/** 0.001° of latitude is 111 m. */
const pin = (north: number) => ({ key: `typed:${north}`, pin: [90.57, 24.12 + north / 111_000] as [number, number] });

describe('a position for the works near, the pin and the question', () => {
  it('has to be good to 50 m; the photo takes a rougher one all the same', () => {
    expect(closeFix({ ...AT, accuracy: 50 })).toMatchObject({ accuracy: 50 });
    for (const accuracy of [50.1, 60, 300, Number.NaN]) expect(closeFix({ ...AT, accuracy }), String(accuracy)).toBeNull();
    expect(closeFix(undefined)).toBeNull();
  });
});

describe('the photo whose spot “Pin it here” offers', () => {
  /** So many metres north of where the first stood. */
  const photo = (north: number, accuracy: number) => ({ position: { lng: 90.57, lat: 24.12 + north / 111_195, accuracy } });
  it.each([
    ['the only one', [photo(0, 12)], 0],
    ['the last one, also when an earlier one is better: “here” is where the phone was last', [photo(0, 8), photo(900, 24)], 1],
    ['and also when the better one was taken beside it', [photo(0, 8), photo(10, 24)], 1],
    ['where the last one is rough, the best of those taken close to it', [photo(900, 5), photo(0, 30), photo(10, 12), photo(20, 180)], 2],
    ['no photo of elsewhere, however good: then the last one, and its line says that it is rough', [photo(0, 8), photo(900, 180)], 1],
    ['close is 50 m, as good as a pin has to be', [photo(0, 8), photo(49, 180)], 0],
    ['and no more', [photo(0, 8), photo(52, 180)], 1],
    ['a rough one never stands in for another rough one', [photo(0, 60), photo(0, 180)], 1],
  ] as const)('%s', (_, photos, nth) => {
    expect(photoToPin(photos)).toBe(photos[nth]);
  });

  it('is none without photos', () => {
    expect(photoToPin([])).toBeNull();
  });
});

describe('what is asked about the site', () => {
  it.each([
    ['the nearest of its sites, close by', { sites: [pin(280), pin(90)], purchase: false }, AT, { key: 'typed:90' }],
    ['nothing far from it', { sites: [pin(2_000)], purchase: false }, AT, null],
    ['a rough position widens “close by” by its size, up to 100 m', { sites: [pin(390)], purchase: false }, { ...AT, accuracy: 3_000 }, { key: 'typed:390' }],
    ['and no more', { sites: [pin(420)], purchase: false }, { ...AT, accuracy: 3_000 }, null],
    ['nothing with no photo', { sites: [pin(90)], purchase: false }, null, null],
    ['where it is, when nobody knows', { sites: [], purchase: false }, AT, 'pin'],
    ['also from a rough position: then the switch says why it is off', { sites: [], purchase: false }, null, 'pin'],
    ['nothing of goods or a service', { sites: [], purchase: true }, AT, null],
  ] as const)('%s', (_, work, at, asked) => {
    expect(aboutSite(work as Parameters<typeof aboutSite>[0], at)).toEqual(asked);
  });
});

it('a work is called as its page calls it, and by its number where it has no name', () => {
  const names = { rid: 'C-1', headlineBn: 'সেতু', headlineEn: null };
  expect([workPage(names, 'bn').name, workPage(names, 'en').name, workPage({ ...names, headlineBn: null }, 'en').name]).toEqual(['সেতু', 'সেতু', 'C-1']);
  expect(workPage({ ...names, headlineBn: null, title: 'Repair of a bridge' }, 'bn').name).toBe('Repair of a bridge');
  expect(workPage(names, 'bn')).toMatchObject({ kind: 'work', id: 'C-1' });
});

describe('the lines before the camera (SPEC §5)', () => {
  it.each([
    ['bn', cameraBn, composeBn],
    ['en', cameraEn, composeEn],
  ] as const)('are the same at the camera view as in the post sheet (%s)', (_, camera, compose) => {
    expect([camera['start.rule'], camera['start.sent'], camera['start.live'], camera['refused.otherApp']]).toEqual([compose['camera.rule'], compose['camera.sent'], compose['camera.live'], compose['camera.no.otherBrowser']]);
  });
});
