// The colour beside a member's name (C21): the same everywhere for one member, and spread over the
// eight colours, so two members of one name differ seven times in eight. And the tag that is theirs alone.

import { describe, expect, it } from 'vitest';
import { MEMBER_MARKS, memberMark, memberTag } from './mark';

describe('memberMark', () => {
  it('is worked out from the account id alone, so it is the same on every screen and after every release', () => {
    // The first byte of `printf <id> | sha256sum`, and what is left of it over 8.
    expect(memberMark('AAAAAAAAAAAAAAAAAAAAAA')).toBe(0x8a % 8);
    expect(memberMark('e2eMember_0123456789ab')).toBe(0x71 % 8);
    expect(memberMark('Zz-_Zz-_Zz-_Zz-_Zz-_Zz')).toBe(0x66 % 8);
  });

  it('is one of eight, and many members are spread evenly over them', () => {
    expect(MEMBER_MARKS).toBe(8);
    const members = Array.from({ length: 4000 }, (_, i) => memberMark(`member-${i}`));
    for (let mark = 0; mark < MEMBER_MARKS; mark++) {
      const n = members.filter((m) => m === mark).length;
      expect(n, `mark ${mark}`).toBeGreaterThan(400);
      expect(n, `mark ${mark}`).toBeLessThan(600);
    }
    expect(members.every((m) => Number.isInteger(m) && m >= 0 && m < MEMBER_MARKS)).toBe(true);
  });
});

describe('memberTag', () => {
  it('is one member’s alone, the same each time, and tells nothing of the account’s id', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `member-${i}`);
    const tags = ids.map(memberTag);
    expect(new Set(tags).size).toBe(ids.length);
    expect(ids.map(memberTag)).toEqual(tags);
    expect(tags.every((tag) => /^[A-Za-z0-9_-]{22}$/.test(tag))).toBe(true);
    // `printf tag:<id> | sha256sum`, not of the id alone: the tag says nothing about the colour either.
    expect(memberTag('AAAAAAAAAAAAAAAAAAAAAA')).toBe('acXdvY8Odhb3D_CQf0J7OG');
  });
});
