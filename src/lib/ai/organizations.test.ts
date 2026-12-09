import { describe, expect, it } from 'vitest';
import { fundingWords, officeNameFor, organizationBn } from './organizations';

describe('organizationBn', () => {
  it('finds the official Bangla name however e-GP writes the English one', () => {
    expect(organizationBn('Local Government Engineering Department (LGED)')).toBe('স্থানীয় সরকার প্রকৌশল অধিদপ্তর (এলজিইডি)');
    expect(organizationBn('Roads & Highways Department (RHD)')).toBe('সড়ক ও জনপথ অধিদপ্তর');
    expect(organizationBn('ROADS AND HIGHWAYS DEPARTMENT')).toBe('সড়ক ও জনপথ অধিদপ্তর');
    expect(organizationBn('Directorate General of Health Services (DGHS)')).toBe('স্বাস্থ্য অধিদপ্তর');
  });
  it('gives nothing for an organisation it does not know, so the English name is kept', () => {
    expect(organizationBn('Shahjalal Fertilizer Company Limited (SFCL)')).toBeNull();
    expect(organizationBn('Zilla Parishad, Gazipur')).toBeNull();
    expect(organizationBn(null)).toBeNull();
  });
});

describe('fundingWords', () => {
  it('turns the budget type into plain words', () => {
    expect(fundingWords('Government')).toEqual({ bn: 'সরকারি টাকা', en: 'government money' });
    expect(fundingWords('Government, Aid or Grant')).toEqual({ bn: 'সরকারি টাকা ও বিদেশি ঋণ বা অনুদান', en: 'government money and foreign aid or grant' });
    expect(fundingWords('Own fund')).toEqual({ bn: 'প্রতিষ্ঠানের নিজস্ব তহবিল', en: 'the organisation’s own fund' });
  });
  it('gives nothing when a part is unknown (the words as printed are used then)', () => {
    expect(fundingWords('Government, Lottery')).toBeNull();
    expect(fundingWords('')).toBeNull();
  });
});

describe('officeNameFor', () => {
  it('gives a known agency named in Bangla its English name on English pages', () => {
    expect(officeNameFor('স্থানীয় সরকার প্রকৌশল অধিদপ্তর', 'en')).toBe('Local Government Engineering Department');
    expect(officeNameFor('সড়ক ও জনপথ অধিদপ্তর', 'en')).toBe('Roads and Highways Department');
    // either encoding of য় (U+09DF, or য + nukta)
    expect(officeNameFor('স্থানী\u09df সরকার প্রকৌশল অধিদপ্তর', 'en')).toBe('Local Government Engineering Department');
    expect(officeNameFor('সড়ক ও জনপথ অধিদপ্তর', 'bn')).toBe('সড়ক ও জনপথ অধিদপ্তর');
    expect(officeNameFor('রাজশাহী ওয়াসা', 'en')).toBe('রাজশাহী ওয়াসা');
    expect(officeNameFor('Executive Engineer, LGED', 'en')).toBe('Executive Engineer, LGED');
  });
});
