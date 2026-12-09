import { describe, expect, it } from 'vitest';
import type { WorkCardData } from '@/lib/data/types';
import { keepPages, readKeptPages } from './kept-pages';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}
const card = (id: string) => ({ workId: id }) as WorkCardData;

describe('kept pages of a list', () => {
  it('come back while the first page is the same', () => {
    const store = memory();
    const first = [card('1'), card('2')];
    keepPages('place:U-166', { items: [...first, card('3'), card('4')], cursor: 'c2' }, store);
    expect(readKeptPages('place:U-166', first, store)).toEqual({ items: [card('1'), card('2'), card('3'), card('4')], cursor: 'c2' });
    expect(readKeptPages('place:U-1', first, store)).toBeNull();
    // the server's first page changed (a new tender came in): start again
    expect(readKeptPages('place:U-166', [card('9'), card('1')], store)).toBeNull();
  });

  it('keeps at most four lists and nothing it cannot read', () => {
    const store = memory();
    for (let i = 0; i < 6; i++) keepPages(`k${i}`, { items: [card('1'), card('2')], cursor: null }, store);
    expect(readKeptPages('k0', [card('1')], store)).toBeNull();
    expect(readKeptPages('k5', [card('1')], store)).not.toBeNull();
    store.setItem('deshmap.feedPages', 'nope');
    expect(readKeptPages('k5', [card('1')], store)).toBeNull();
  });
});
