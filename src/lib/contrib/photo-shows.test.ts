import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WORK_TYPES } from '../i18n';
import { isPhotoShows, PHOTO_SHOWS, photoShowsWork } from './photo-shows';

describe('photoShowsWork', () => {
  it('keeps every work when nothing was tapped or "something else" was', () => {
    for (const t of WORK_TYPES) {
      expect(photoShowsWork(null, t)).toBe(true);
      expect(photoShowsWork('other', t)).toBe(true);
    }
  });

  it('maps each tap to its work types', () => {
    expect(photoShowsWork('road', 'road')).toBe(true);
    expect(photoShowsWork('road', 'bridge_culvert')).toBe(false);
    expect(photoShowsWork('bridge_culvert', 'bridge_culvert')).toBe(true);
    expect(photoShowsWork('bridge_culvert', 'road')).toBe(false);
    expect(photoShowsWork('drain', 'water_sanitation')).toBe(true);
    expect(photoShowsWork('drain', 'irrigation_embankment')).toBe(true);
    expect(photoShowsWork('drain', 'road')).toBe(false);
    for (const t of ['building_education', 'building_health', 'building_other', 'religious_community', 'market_ghat']) expect(photoShowsWork('building', t)).toBe(true);
    expect(photoShowsWork('building', 'road')).toBe(false);
    expect(photoShowsWork('building', 'water_sanitation')).toBe(false);
  });

  it('hides goods and services from every kind of site', () => {
    for (const shows of ['road', 'bridge_culvert', 'drain', 'building'] as const) {
      for (const t of ['vehicles_equipment', 'medical_supplies', 'it_office_supplies', 'food_relief', 'consultancy_services', 'electricity']) {
        expect(photoShowsWork(shows, t)).toBe(false);
      }
    }
  });

  it('never hides a work whose type names no object or is not known', () => {
    for (const shows of PHOTO_SHOWS) {
      expect(photoShowsWork(shows, 'other')).toBe(true);
      expect(photoShowsWork(shows, 'repair_maintenance')).toBe(true);
      expect(photoShowsWork(shows, null)).toBe(true);
      expect(photoShowsWork(shows, undefined)).toBe(true);
      expect(photoShowsWork(shows, 'a_type_added_later')).toBe(true);
    }
  });

  it('gives each site-like work type to exactly one tap', () => {
    const site = ['road', 'bridge_culvert', 'water_sanitation', 'irrigation_embankment', 'building_education', 'building_health', 'building_other', 'religious_community', 'market_ghat'];
    for (const t of site) {
      const taps = (['road', 'bridge_culvert', 'drain', 'building'] as const).filter((s) => photoShowsWork(s, t));
      expect(taps, t).toHaveLength(1);
    }
  });
});

describe('PHOTO_SHOWS', () => {
  it('is what the database accepts (migration 143)', () => {
    const sql = readFileSync(join(process.cwd(), 'db/migrations/143_photo_shows.sql'), 'utf8');
    const list = /photo_shows in \(([^)]*)\)/.exec(sql)?.[1] ?? '';
    expect(list.split(',').map((s) => s.trim().replace(/'/g, ''))).toEqual([...PHOTO_SHOWS]);
  });

  it('recognises its own values only', () => {
    expect(PHOTO_SHOWS.every(isPhotoShows)).toBe(true);
    expect(isPhotoShows('bridge')).toBe(false);
    expect(isPhotoShows(null)).toBe(false);
  });
});
