import { describe, expect, it } from 'vitest';
import { photoShowsWork } from '@/lib/contrib/photo-shows';
import { distanceToRoad, joinRoads, keptRoad, NO_ROAD, roadWorks, snapToRoad, type RoadLink, type TileRoad } from './road-snap';

// A phone in Patgram; roads run east-west, `north` metres from it.
const AT = { lng: 89.06887, lat: 26.37082 };
const M_LAT = 1 / 110_574;
const M_LNG = 1 / (Math.cos((AT.lat * Math.PI) / 180) * 111_320);

function road(code: string, north: number, opts: Partial<TileRoad> & { from?: number; to?: number } = {}): TileRoad {
  const { from = -500, to = 500, ...rest } = opts;
  const lat = AT.lat + north * M_LAT;
  return { code, name: `Road ${code}`, type: 'Upazila Road', line: [[[AT.lng + from * M_LNG, lat], [AT.lng + to * M_LNG, lat]]], links: [], total: 0, ...rest };
}
const fix = (accuracy: number) => ({ ...AT, accuracy });
const link = (rid: string, stage: string, date: string | null = null): RoadLink => ({ rid, headlineBn: null, headlineEn: rid, stage, workType: null, date });

describe('snapToRoad', () => {
  it('is on a road within 30 m plus the accuracy, and not beyond', () => {
    expect(snapToRoad(fix(10), [road('a', 39.5)]).map((r) => r.code)).toEqual(['a']);
    expect(snapToRoad(fix(10), [road('a', 40.5)])).toEqual([]);
    expect(snapToRoad(fix(0), [road('a', 29.5)]).map((r) => r.code)).toEqual(['a']);
    expect(snapToRoad(fix(0), [road('a', 30.5)])).toEqual([]);
  });

  it('counts the accuracy only up to 50 m, and never below 0', () => {
    expect(snapToRoad(fix(500), [road('a', 79.5)]).map((r) => r.code)).toEqual(['a']);
    expect(snapToRoad(fix(500), [road('a', 80.5)])).toEqual([]);
    expect(snapToRoad(fix(-20), [road('a', 30.5)])).toEqual([]);
  });

  it('says how far the road is', () => {
    expect(snapToRoad(fix(5), [road('a', 12)])[0].distanceM).toBeCloseTo(12, 0);
  });

  it('a parallel road 40 m away is not a junction on a good fix', () => {
    const out = snapToRoad(fix(5), [road('far', 45), road('near', 5)]);
    expect(out.map((r) => r.code)).toEqual(['near']);
  });

  it('a parallel road within the accuracy is as likely: both, nearest first', () => {
    const out = snapToRoad(fix(30), [road('far', 34), road('near', 5), road('farther', 37)]);
    expect(out.map((r) => r.code)).toEqual(['near', 'far']);
  });

  it('a junction names every road within 10 m of the nearest, at most 3', () => {
    const cross = (code: string, east: number): TileRoad => ({
      ...road(code, 0),
      line: [[[AT.lng + east * M_LNG, AT.lat - 500 * M_LAT], [AT.lng + east * M_LNG, AT.lat + 500 * M_LAT]]],
    });
    const out = snapToRoad(fix(3), [road('a', 2), cross('b', 6), cross('c', -9), road('d', -11.5), road('e', 20)]);
    expect(out.map((r) => r.code)).toEqual(['a', 'b', 'c']);
  });

  it('measures a multi-part road to its nearest part', () => {
    const r = road('m', 200);
    r.line.push(road('m', 8).line[0]);
    expect(distanceToRoad([AT.lng, AT.lat], r)).toBeCloseTo(8, 0);
    expect(snapToRoad(fix(5), [r]).map((x) => x.code)).toEqual(['m']);
  });

  it('joins one road cut at a tile edge: one road, not a junction with itself', () => {
    const west = road('j', 3, { from: -500, to: 0, links: [link('W1', 'under_way')], total: 1 });
    const east = road('j', 3, { from: 0, to: 500, links: [link('W1', 'under_way')], total: 1 });
    const joined = joinRoads([west, east]);
    expect(joined).toHaveLength(1);
    expect(joined[0].line).toHaveLength(2);
    expect(joined[0].links).toHaveLength(1);
    const out = snapToRoad(fix(5), [west, east]);
    expect(out.map((r) => r.code)).toEqual(['j']);
    expect(out[0].total).toBe(1);
  });

  it('carries each road’s open reports: joined across tiles, each once, newest first; none from an old tile', () => {
    const west = road('j', 3, { from: -500, to: 0, reports: [{ id: '7', shows: 'drain', date: '2026-12-01' }], reportsTotal: 4 });
    const east = road('j', 3, {
      from: 0,
      to: 500,
      reports: [
        { id: '7', shows: 'drain', date: '2026-12-01' },
        { id: '9', shows: null, date: '2026-12-18' },
      ],
      reportsTotal: 5,
    });
    const [on] = snapToRoad(fix(5), [west, east]);
    expect(on.reports.map((r) => r.id)).toEqual(['9', '7']);
    expect(on.reportsTotal).toBe(5);
    const [old] = snapToRoad(fix(5), [road('o', 3)]);
    expect(old).toMatchObject({ reports: [], reportsTotal: 0 });
  });

  it('no roads, or no position: none', () => {
    expect(snapToRoad(fix(5), [])).toEqual([]);
    expect(snapToRoad(null, [road('a', 1)])).toEqual([]);
    expect(snapToRoad({ lng: Number.NaN, lat: AT.lat, accuracy: 5 }, [road('a', 1)])).toEqual([]);
  });

  it('a fix without an accuracy counts as the roughest listed', () => {
    expect(snapToRoad({ ...AT, accuracy: Number.NaN }, [road('a', 79)]).map((r) => r.code)).toEqual(['a']);
  });
});

describe('roadWorks', () => {
  const snapped = (code: string, links: RoadLink[], total = links.length) => ({ code, name: null, type: null, distanceM: 1, links, total, reports: [], reportsTotal: 0 });

  it('orders by Find it order, then newest first', () => {
    const { works, total } = roadWorks(
      [snapped('a', [link('P', 'planned', '2026-01-01'), link('U1', 'under_way', '2025-01-01'), link('T', 'tender_open', '2026-02-01'), link('U2', 'under_way', '2026-03-01'), link('D', 'completed', null)])],
      new Set(),
    );
    expect(works.map((w) => w.rid)).toEqual(['T', 'U2', 'U1', 'P', 'D']);
    expect(total).toBe(5);
  });

  it('shows at most 5, with the total the server counted', () => {
    const links = Array.from({ length: 8 }, (_, i) => link(`W${i}`, 'under_way', `2026-01-0${i + 1}`));
    const { works, total } = roadWorks([snapped('a', links, 23)], new Set());
    expect(works).toHaveLength(5);
    expect(works[0].rid).toBe('W7');
    expect(total).toBe(23);
  });

  it('skips works already listed by their pin or line, and lists a work named by two roads once', () => {
    const { works, total } = roadWorks(
      [snapped('a', [link('X', 'under_way'), link('Y', 'planned')], 2), snapped('b', [link('Y', 'planned'), link('Z', 'completed')], 2)],
      new Set(['X']),
    );
    expect(works.map((w) => w.rid)).toEqual(['Y', 'Z']);
    expect(total).toBe(2);
  });

  it('nothing on the road: nothing', () => {
    expect(roadWorks([], new Set())).toEqual({ works: [], total: 0, listed: 0, hidden: 0 });
    expect(roadWorks([snapped('a', [])], new Set())).toEqual({ works: [], total: 0, listed: 0, hidden: 0 });
  });

  it('the chosen work is not listed but still counted, whether or not the server sent it', () => {
    const links = Array.from({ length: 8 }, (_, i) => link(`W${i}`, 'under_way', `2026-01-0${i + 1}`));
    // Chosen from the list: shown above it, so 6 of 9 are on the screen.
    const fromList = roadWorks([snapped('a', links, 9)], new Set(), 5, 'W7');
    expect(fromList.works.map((w) => w.rid)).toEqual(['W6', 'W5', 'W4', 'W3', 'W2']);
    expect(fromList).toMatchObject({ total: 9, listed: 6 });
    // Chosen by search, the 9th work naming the road (past the server's 8): the count does not change.
    const pastCap = roadWorks([snapped('a', links, 9)], new Set(), 5, 'W8');
    expect(pastCap.works).toHaveLength(5);
    expect(pastCap).toMatchObject({ total: 9, listed: 5 });
    // All of them on the screen: no count to show.
    const few = roadWorks([snapped('a', links.slice(0, 3), 3)], new Set(), 5, 'W0');
    expect(few).toMatchObject({ total: 3, listed: 3 });
  });
  it('leaves out what the photo\'s type tap rules out, and counts it', () => {
    const links = [{ ...link('R1', 'under_way'), workType: 'road' }, { ...link('B1', 'under_way'), workType: 'bridge_culvert' }, { ...link('B2', 'planned'), workType: 'bridge_culvert' }, link('U1', 'planned')];
    const bridges = roadWorks([snapped('a', links, 6)], new Set(), 5, null, (l) => photoShowsWork('bridge_culvert', l.workType));
    // The road work is hidden; the one with no type is kept (a tap never hides a work of unknown type).
    expect(bridges.works.map((w) => w.rid)).toEqual(['B1', 'B2', 'U1']);
    expect(bridges).toMatchObject({ total: 5, listed: 3, hidden: 1 });
    // The chosen work is never hidden by the tap.
    const chosenRoad = roadWorks([snapped('a', links, 4)], new Set(), 5, 'R1', (l) => photoShowsWork('bridge_culvert', l.workType));
    expect(chosenRoad).toMatchObject({ total: 4, listed: 4, hidden: 0 });
  });
});

describe('keptRoad', () => {
  const a = { code: 'a' };
  const b = { code: 'b' };
  it('keeps the only road, none at a junction until one is chosen, and what the person chose', () => {
    expect(keptRoad([a], null)).toBe(a);
    expect(keptRoad([a, b], null)).toBeNull();
    expect(keptRoad([a, b], 'b')).toBe(b);
    expect(keptRoad([a], NO_ROAD)).toBeNull();
    expect(keptRoad([], null)).toBeNull();
  });
  it('keeps none when the chosen road is no longer near (the phone moved)', () => {
    expect(keptRoad([b], 'a')).toBeNull();
  });
});
