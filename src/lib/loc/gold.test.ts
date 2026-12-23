import { describe, expect, it } from 'vitest';
import { goldClass, goldRank, goldSplit, kindFits, parseHomePoint, scoreGold, titleNamesInstitution, walkMode } from './gold';

describe('goldClass', () => {
  it('takes the work type when it names an asset', () => {
    expect(goldClass('building_education', 'Construction of a mosque')).toBe('education');
    expect(goldClass('bridge_culvert', null)).toBe('bridge');
    expect(goldClass('irrigation_embankment', 'Re-excavation of a khal')).toBe('embankment');
  });
  it('reads the title of repairs and other buildings', () => {
    expect(goldClass('repair_maintenance', 'Repair of Uttarpara Govt. Primary School')).toBe('education');
    expect(goldClass('repair_maintenance', 'Repair of Kalitala Jame Masjid')).toBe('religious');
    expect(goldClass('building_other', 'Construction of Union Parishad Complex')).toBe('government');
    expect(goldClass('repair_maintenance', 'Repair of culvert on Rampur road')).toBe('bridge');
    expect(goldClass('repair_maintenance', 'Maintenance of Rampur - Shibganj road')).toBe('road');
  });
  it('falls back to government for an unnamed building and other for the rest', () => {
    expect(goldClass('building_other', 'Construction of a boundary wall')).toBe('government');
    expect(goldClass('electricity', 'Supply of transformer')).toBe('other');
  });
});

describe('kindFits', () => {
  it('matches institutions to their own kind', () => {
    expect(kindFits('education', 'education', 'school')).toBe(true);
    expect(kindFits('education', 'religious', 'mosque')).toBe(false);
    expect(kindFits('market', 'crossing', 'ghat')).toBe(true);
    expect(kindFits('bridge', 'crossing', 'ghat')).toBe(false);
  });
  it('never takes a settlement, never a landmark for a road, a river only for an embankment', () => {
    expect(kindFits('other', 'settlement', 'village')).toBe(false);
    expect(kindFits('road', 'market', 'marketplace')).toBe(false);
    expect(kindFits('embankment', 'water', 'waterway')).toBe(true);
    expect(kindFits('water', 'water', 'waterway')).toBe(false);
  });
});

describe('goldRank and goldSplit', () => {
  it('is reproducible and depends on the class', () => {
    expect(goldRank('s', 'road', 'T-1')).toBe(goldRank('s', 'road', 'T-1'));
    expect(goldRank('s', 'road', 'T-1')).not.toBe(goldRank('s', 'bridge', 'T-1'));
  });
  it('halves every class exactly, the odd one to holdout', () => {
    const rows = [
      ...Array.from({ length: 41 }, (_, i) => ({ recordId: `T-${i}`, cls: 'road' })),
      ...Array.from({ length: 10 }, (_, i) => ({ recordId: `C-${i}`, cls: 'bridge' })),
    ];
    const s = goldSplit('seed', rows);
    const count = (cls: string, split: string) => rows.filter((r) => r.cls === cls && s.get(r.recordId) === split).length;
    expect([count('road', 'holdout'), count('road', 'dev')]).toEqual([21, 20]);
    expect([count('bridge', 'holdout'), count('bridge', 'dev')]).toEqual([5, 5]);
    expect(goldSplit('seed', [...rows].reverse())).toEqual(s);
  });
});

describe('scoreGold', () => {
  it('judges each row by its own tolerance and keeps unplaced rows out of precision', () => {
    const s = scoreGold([
      { errorM: 120, toleranceM: 150 },
      { errorM: 120, toleranceM: 100 },
      { errorM: 0, toleranceM: 100 },
      { errorM: null, toleranceM: 150 },
    ]);
    expect(s).toMatchObject({ nGold: 4, nPlaced: 3, hits: 2, recall: 0.5, medianErrM: 120 });
    expect(s.precision).toBeCloseTo(2 / 3);
    expect(s.wilsonLo).toBeLessThan(s.precision);
  });
  it('is zero with nothing placed', () => {
    expect(scoreGold([{ errorM: null, toleranceM: 150 }])).toMatchObject({ nPlaced: 0, precision: 0, wilsonLo: 0, medianErrM: null });
  });
});

describe('parseHomePoint and walkMode', () => {
  it('reads lat,lon and refuses points outside Bangladesh', () => {
    expect(parseHomePoint('24.5, 90.1')).toEqual({ lat: 24.5, lon: 90.1 });
    expect(parseHomePoint(undefined)).toBeNull();
    expect(() => parseHomePoint('51.5,0.1')).toThrow();
    expect(() => parseHomePoint('north')).toThrow();
  });
  it('walks near items up to the cap and sends the rest to satellite', () => {
    expect(walkMode(1.2, 2.5, 0)).toBe('foot');
    expect(walkMode(1.2, 2.5, 20)).toBe('satellite');
    expect(walkMode(3, 2.5, 0)).toBe('satellite');
    expect(walkMode(null, 2.5, 0)).toBe('satellite');
  });
});

describe('goldClass for religious works', () => {
  it('counts a madrasa as education and a mosque as religious', () => {
    expect(goldClass('religious_community', 'Construction of Rampur Dakhil Madrasa')).toBe('education');
    expect(goldClass('religious_community', 'Improvement of Rampur Jame Mosque')).toBe('religious');
    expect(goldClass('religious_community', 'Improvement of a shrine')).toBe('religious');
  });
});

describe('titleNamesInstitution', () => {
  it('needs the core followed by the class word', () => {
    expect(titleNamesInstitution('education', 'construction of rampur gobt primari schul', 'rampur')).toBe(true);
    expect(titleNamesInstitution('health', 'construction of harua community clinic at maijbag union', 'maijbag')).toBe(false);
    expect(titleNamesInstitution('health', 'construction of harua community clinic', 'harua')).toBe(true);
    expect(titleNamesInstitution('education', 'improvement of hakimpur bajar jame moskue', 'hakimpur')).toBe(false);
  });
  it('lets water works name any institution but a river', () => {
    expect(titleNamesInstitution('water', 'tubewell at kalitala jame moskue', 'kalitala')).toBe(true);
    expect(titleNamesInstitution('water', 'tubewell beside kalitala khal', 'kalitala')).toBe(false);
  });
});
