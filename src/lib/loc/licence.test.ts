import { describe, expect, it } from 'vitest';
import { geometryPublishable, PUBLISHABLE_SQL, UNPUBLISHABLE_LICENCES } from './licence';

describe('geometry in the open files', () => {
  it('keeps OpenStreetMap-derived and LGED-survey coordinates out', () => {
    expect(geometryPublishable('ODbL-1.0')).toBe(false);
    expect(geometryPublishable('hdx-other')).toBe(false);
  });
  it('keeps the Survey of Bangladesh NSDI points (no reuse licence stated) out', () => {
    expect(geometryPublishable('nsdi-none')).toBe(false);
    expect(PUBLISHABLE_SQL).toContain(`'nsdi-none'`);
  });
  it('keeps renumbered-code road lines (card B5b) out until the owner rules, but not the other LGED lines', () => {
    expect(geometryPublishable('lged-renum')).toBe(false);
    expect(PUBLISHABLE_SQL).toContain(`'lged-renum'`);
    expect(geometryPublishable('lged')).toBe(true);
  });
  it('keeps RHD GIS lines (card K7, no reuse licence stated) out of the bulk file and the API', () => {
    expect(geometryPublishable('rhd-gis')).toBe(false);
    expect(PUBLISHABLE_SQL).toContain(`'rhd-gis'`);
  });
  it('keeps LGED urban programme drawings (card LG1, no licence stated, a private matching aid) out', () => {
    expect(geometryPublishable('lgcrrp-mis')).toBe(false);
    expect(PUBLISHABLE_SQL).toContain(`'lgcrrp-mis'`);
  });
  it('keeps DGHS facility coordinates (site-only, owner 24 Dec 2026) out', () => {
    expect(geometryPublishable('dghs-site')).toBe(false);
    expect(PUBLISHABLE_SQL).toContain(`'dghs-site'`);
  });
  it('publishes the records’ own coordinates and older rows without a licence', () => {
    expect(geometryPublishable('public_record')).toBe(true);
    expect(geometryPublishable('lged')).toBe(true);
    expect(geometryPublishable(null)).toBe(true);
  });
  it('says the same in SQL', () => {
    for (const l of UNPUBLISHABLE_LICENCES) expect(PUBLISHABLE_SQL).toContain(`'${l}'`);
    expect(PUBLISHABLE_SQL).not.toMatch(/;|--/);
  });
});
