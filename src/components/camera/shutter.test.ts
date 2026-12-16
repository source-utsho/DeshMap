import { describe, expect, it } from 'vitest';
import { GPS_LIST_M } from './ar-math';
import { frameSize, MAX_FRAME_PX, shotFix } from './shutter';

describe('frameSize', () => {
  it('keeps the video’s own size when it is small enough', () => {
    expect(frameSize(1280, 720)).toEqual({ width: 1280, height: 720 });
    expect(frameSize(MAX_FRAME_PX, 1000)).toEqual({ width: MAX_FRAME_PX, height: 1000 });
  });

  it('caps the long side at 2048 px, keeping the shape (landscape and portrait)', () => {
    expect(frameSize(4096, 3072)).toEqual({ width: 2048, height: 1536 });
    expect(frameSize(3024, 4032)).toEqual({ width: 1536, height: 2048 });
    expect(frameSize(4000, 1)).toEqual({ width: 2048, height: 1 });
  });

  it('has no frame before the video has a picture', () => {
    expect(frameSize(0, 0)).toBeNull();
    expect(frameSize(640, 0)).toBeNull();
    expect(frameSize(Number.NaN, 480)).toBeNull();
  });
});

describe('shotFix', () => {
  it('hands a good position to the flow in its own shape', () => {
    expect(shotFix({ lngLat: [89.32, 25.001], accuracy: 8 })).toEqual({ lng: 89.32, lat: 25.001, accuracy: 8 });
    expect(shotFix({ lngLat: [89.32, 25.001], accuracy: GPS_LIST_M })).not.toBeNull();
  });

  it('gives none for no position or a rough one (the flow then offers search, no "Pin it here")', () => {
    expect(shotFix(null)).toBeNull();
    expect(shotFix({ lngLat: [89.32, 25.001], accuracy: GPS_LIST_M + 1 })).toBeNull();
    expect(shotFix({ lngLat: [89.32, 25.001], accuracy: Number.NaN })).toBeNull();
  });
});
