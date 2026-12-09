// "Near me" on the real outline files (public/geo, written by scripts/build-nearme.ts) against
// PostGIS on the full outlines: how often the browser's lookup names the same upazila and union.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '@/lib/db';
import type { LngLat } from '../config';
import type { GeoFileJson } from '../geo-codec';
import { GEO_DIR } from '../geo-files';
import { NearMeLookup } from '../nearme';

const dir = join(process.cwd(), 'public', GEO_DIR);
const lookup = () => new NearMeLookup(async (file) => JSON.parse(await readFile(join(dir, file), 'utf8')) as GeoFileJson);

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

interface Truth {
  lng: number;
  lat: number;
  upazila: string | null;
  union: string | null;
}

/** For each point, the current upazila / city corporation and union / pourashava whose full outline holds it. */
async function truth(points: { lng: number; lat: number }[]): Promise<Truth[]> {
  return sql<Truth[]>`
    select p.lng, p.lat,
           (select place_id from pub.place where status = 'current' and tier in ('upazila', 'city_corporation')
               and st_contains(geom, st_setsrid(st_point(p.lng, p.lat), 4326)) limit 1) as upazila,
           (select place_id from pub.place where status = 'current' and tier in ('union', 'pourashava')
               and st_contains(geom, st_setsrid(st_point(p.lng, p.lat), 4326)) limit 1) as union
      from unnest(${points.map((p) => p.lng)}::float8[], ${points.map((p) => p.lat)}::float8[]) as p(lng, lat)`;
}

async function score(points: Truth[]) {
  const near = lookup();
  let upazila = 0;
  let union = 0;
  let unionKnown = 0;
  const wrong: string[] = [];
  for (const p of points) {
    const found = await near.locate([p.lng, p.lat] as LngLat);
    const got = found.kind === 'found' ? found.place.placeId : 'outside';
    if (got === p.upazila) upazila++;
    else wrong.push(`${p.lng.toFixed(4)},${p.lat.toFixed(4)}: ${p.upazila} → ${got}`);
    if (p.union) {
      unionKnown++;
      if (found.kind === 'found' && found.union?.placeId === p.union) union++;
    }
  }
  return { n: points.length, upazila: upazila / points.length, union: unionKnown ? union / unionKnown : 1, wrong };
}

describe('near me on the real outlines', () => {
  it('names the upazila of every upazila’s label point', { timeout: 120_000 }, async () => {
    const centres = await sql<{ lng: number; lat: number }[]>`
      select st_x(centre) as lng, st_y(centre) as lat from pub.place
       where status = 'current' and tier in ('upazila', 'city_corporation') and has_outline and centre is not null`;
    const result = await score((await truth(centres)).filter((t) => t.upazila));
    console.log(`upazila label points: ${result.n}, upazila right ${(result.upazila * 100).toFixed(1)}%, union right ${(result.union * 100).toFixed(1)}%`, result.wrong.slice(0, 5));
    expect(result.upazila).toBeGreaterThanOrEqual(0.99);
  });

  it('names the upazila and union of random points, borders included', { timeout: 300_000 }, async () => {
    // 1,500 points spread over the country in proportion to area, anywhere inside an upazila.
    const points = await sql<{ lng: number; lat: number }[]>`
      select st_x(g) as lng, st_y(g) as lat
        from (select (st_dump(st_generatepoints(geom, 1500, 42))).geom as g from pub.place where place_id = 'BD') x`;
    const known = (await truth(points)).filter((t) => t.upazila);
    const result = await score(known);
    console.log(
      `random points inside an upazila: ${result.n}, upazila right ${(result.upazila * 100).toFixed(1)}%, union right ${(result.union * 100).toFixed(1)}%`,
      result.wrong.slice(0, 8),
    );
    expect(result.upazila).toBeGreaterThanOrEqual(0.97);
    expect(result.union).toBeGreaterThanOrEqual(0.9);
  });
});
