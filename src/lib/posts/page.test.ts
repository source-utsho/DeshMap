import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkCardData } from '../data/types';

// The title a post keeps of its page (docs/specs/network-3-posts, C30), where a name is longer than
// the table takes. The data is made up; ./page.int.test.ts reads the real pages.

const cards = vi.fn<(rows: { workId: string }[], today: string) => Promise<(WorkCardData | null)[]>>();
const firm = vi.fn();
const place = vi.fn();
vi.mock('../data', () => ({ workIdOfRecord: async () => '7', getPlace: (id: string) => place(id), getOffice: vi.fn(), getFirm: (id: string) => firm(id) }));
vi.mock('../data/card', () => ({ loadCardsAligned: (rows: { workId: string }[], today: string) => cards(rows, today) }));
const { resolvePage } = await import('./page');

const card = (over: Partial<WorkCardData>) => ({ workId: '7', recordId: 'C-7', headlineBn: null, headlineEn: null, title: null, stage: 'under_way', ...over }) as WorkCardData;
const letters = (text: string) => [...text].length;

beforeEach(() => {
  for (const read of [cards, firm, place]) read.mockReset();
});

describe('the title a post keeps', () => {
  it('is the headline, however long the title in the record is', async () => {
    cards.mockResolvedValue([card({ headlineBn: 'রাস্তা মেরামত', headlineEn: 'Road repair', title: 'x'.repeat(2_000) })]);
    expect(await resolvePage({ kind: 'work', id: 'C-7' })).toMatchObject({ titleBn: 'রাস্তা মেরামত', titleEn: 'Road repair' });
  });

  it('is cut at 300 where a work has no headline, and never inside a letter', async () => {
    // 299 letters, then one of three code points: it does not fit, so it goes whole.
    cards.mockResolvedValue([card({ title: `${'a'.repeat(299)}ক্ষ${'b'.repeat(50)}` })]);
    expect(await resolvePage({ kind: 'work', id: 'C-7' })).toMatchObject({ titleBn: 'a'.repeat(299), titleEn: 'a'.repeat(299) });
    // Two code points a letter: 150 letters.
    cards.mockResolvedValue([card({ title: 'কি'.repeat(400) })]);
    const page = await resolvePage({ kind: 'work', id: 'C-7' });
    expect(page?.titleBn).toBe('কি'.repeat(150));
    expect(letters(page!.titleBn)).toBe(300);
  });

  it('is one line', async () => {
    firm.mockResolvedValue({ firmId: '12', name: ' M/S  Example\r\nTraders\t(JV) ' });
    expect(await resolvePage({ kind: 'firm', id: '12' })).toEqual({ kind: 'firm', id: '12', titleBn: 'M/S Example Traders (JV)', titleEn: 'M/S Example Traders (JV)', stage: null, planStale: false });
  });
});

describe('the stage a post keeps', () => {
  it('is read against the day in Dhaka', async () => {
    cards.mockResolvedValue([card({ title: 'x' })]);
    await resolvePage({ kind: 'work', id: 'C-7' }, new Date('2026-12-25T17:59:59Z'));
    await resolvePage({ kind: 'work', id: 'C-7' }, new Date('2026-12-25T18:00:00Z'));
    expect(cards.mock.calls.map(([rows, today]) => [rows, today])).toEqual([
      [[{ workId: '7' }], '2026-12-25'],
      [[{ workId: '7' }], '2026-12-26'],
    ]);
  });

  it.each([true, 'council'] as const)('says whether the plan was old (%s)', async (planStale) => {
    cards.mockResolvedValue([card({ title: 'x', stage: 'planned', planStale })]);
    expect(await resolvePage({ kind: 'work', id: 'C-7' })).toMatchObject({ stage: 'planned', planStale: true });
  });

  it('is for a work that is still there when its card is read', async () => {
    cards.mockResolvedValue([null]);
    expect(await resolvePage({ kind: 'work', id: 'C-7' })).toBeNull();
  });
});

describe('a place that is no longer a unit of its own', () => {
  const places: Record<string, object> = {
    'U-1': { placeId: 'U-1', tier: 'upazila', nameBn: 'পুরোনো', nameEn: 'Old', status: 'reclassified', successorId: 'U-2' },
    'U-2': { placeId: 'U-2', tier: 'upazila', nameBn: 'নতুন', nameEn: 'New', status: 'current', successorId: null },
    // Nobody knows what it became: its page still stands.
    'PS-3': { placeId: 'PS-3', tier: 'pourashava', nameBn: 'তিন পৌরসভা', nameEn: 'Three Pourashava', status: 'unexplained', successorId: null },
    'U-4': { placeId: 'U-4', tier: 'upazila', nameBn: 'চার', nameEn: 'Four', status: 'dissolved', successorId: 'U-5' },
  };
  beforeEach(() => void place.mockImplementation(async (id: string) => places[id] ?? null));

  it('stands for the place that took over, under its name', async () => {
    expect(await resolvePage({ kind: 'place', id: 'U-1' })).toEqual({ kind: 'place', id: 'U-2', titleBn: 'নতুন উপজেলা', titleEn: 'New Upazila', stage: null, planStale: false });
  });

  it('or for itself where none did, and for nothing where that one is gone', async () => {
    expect(await resolvePage({ kind: 'place', id: 'PS-3' })).toMatchObject({ id: 'PS-3', titleBn: 'তিন পৌরসভা', titleEn: 'Three Pourashava' });
    expect(await resolvePage({ kind: 'place', id: 'U-4' })).toBeNull();
  });
});
