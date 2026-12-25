import { describe, expect, it } from 'vitest';
import { ABOUT_LISTS, aboutListKeys, isAboutList } from './about';

describe('about here: the lists', () => {
  it('gives each allowed list its own credit and names', () => {
    expect([...ABOUT_LISTS]).toEqual(['nsdi', 'osm', 'dghs_loc']);
    expect(ABOUT_LISTS.map((l) => aboutListKeys(l)?.credit)).toEqual(['loc.about.credit.nsdi', 'loc.about.credit.osm', 'loc.about.credit.dghs_loc']);
    expect(aboutListKeys('osm')).toEqual({ short: 'loc.about.list.short.osm', long: 'loc.about.list.long.osm', credit: 'loc.about.credit.osm' });
  });

  it('gives an unknown or never-allowed list nothing', () => {
    for (const list of ['deshmap_pin', 'lged_edu', 'overture', '', 'OSM', 'toString']) {
      expect(isAboutList(list), list).toBe(false);
      expect(aboutListKeys(list), list).toBeNull();
    }
  });
});
