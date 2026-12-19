import { describe, expect, it } from 'vitest';
import { FS, RS, splitRows } from './psql-rows';

// The strings are what psql 16 prints for `-X -q -At -F $'\x1f' -R $'\x1e'` (checked on the
// deshmap-pg container, 20 Dec 2026).
describe('splitRows', () => {
  it('keeps a line break and a tab inside a field', () => {
    // select E'a\nb', E'c\td', '' union all select 'x', null, 'z'
    const out = `a\nb${FS}c\td${FS}${RS}x${FS}${FS}z\n`;
    expect(splitRows(out)).toEqual([
      ['a\nb', 'c\td', ''],
      ['x', '', 'z'],
    ]);
  });

  it('a value ending in a line break keeps it: only psql\'s own last newline is dropped', () => {
    expect(splitRows(`one\n${FS}two\n\n`)).toEqual([['one\n', 'two\n']]);
  });

  it('a field that is only line breaks and tabs is one field', () => {
    expect(splitRows(`\n\t\n${FS}x\n`)).toEqual([['\n\t\n', 'x']]);
  });

  it('no rows: psql prints nothing', () => {
    expect(splitRows('')).toEqual([]);
  });

  it('a lone empty or null value reads as no row, so a null count stays NaN in whNumber', () => {
    // select null prints just the newline
    expect(splitRows('\n')).toEqual([]);
    expect(splitRows(`${FS}\n`)).toEqual([['', '']]);
  });
});
