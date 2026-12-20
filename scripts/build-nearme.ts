// Writes the static place files the map route reads in the browser (docs/SPEC.md §1 "Near me"):
//
//   public/geo/<version>/districts.json   the 64 districts, 440 m outlines (step 1 of "near me")
//   public/geo/<version>/d/<district>.json that district's upazilas, city corporations, unions and
//                                          pourashavas, 55 m outlines (step 2)
//   public/geo/<version>/places.json       divisions, districts, upazilas: names and boxes, no
//                                          outlines (the place picker)
//   src/lib/map/geo-files.ts               where they are, so the app asks for this version
//
// <version> is a hash of the contents, so a browser never mixes two versions; older versions are
// removed. Run after the places change (etl/places/run.sh), then commit the result:
//
//   set -a; . ~/services/deshmap/deshmap.env; set +a
//   pnpm exec tsx scripts/build-nearme.ts
//
// The outlines are COD-AB v03 (CC BY-IGO) and geoBoundaries (CC BY 3.0 IGO) via pub.place; nothing
// else from the warehouse goes into these files.

import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { sql } from '../src/lib/db/index.ts';
import { encodeRing, GEO_FORMAT, ringsOf, type GeoFileJson, type GeoPlaceJson } from '../src/lib/map/geo-codec.ts';

const PUBLIC_DIR = join(process.cwd(), 'public', 'geo');
const MODULE = join(process.cwd(), 'src', 'lib', 'map', 'geo-files.ts');

interface Row {
  place_id: string;
  tier: string;
  parent_id: string | null;
  district_id: string | null;
  name_bn: string;
  name_en: string;
  xmin: number | null;
  ymin: number | null;
  xmax: number | null;
  ymax: number | null;
  g: string | null;
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;

function toPlace(row: Row, withOutline: boolean): GeoPlaceJson {
  const place: GeoPlaceJson = {
    id: row.place_id,
    t: row.tier,
    p: row.parent_id,
    bn: row.name_bn,
    en: row.name_en,
    b: row.xmin === null ? null : [round4(row.xmin), round4(row.ymin!), round4(row.xmax!), round4(row.ymax!)],
  };
  if (withOutline && row.g) {
    const rings = ringsOf(JSON.parse(row.g) as { type: string; coordinates: unknown })
      .map((ring) => encodeRing(ring as [number, number][]))
      // A ring of fewer than three points encloses nothing.
      .filter((ring) => ring.length >= 6);
    if (rings.length) place.g = rings;
  }
  return place;
}

const json = (file: GeoFileJson) => JSON.stringify(file);

async function main(): Promise<void> {
  const columns = sql`place_id, tier, parent_id, district_id, name_bn, name_en,
    st_xmin(bbox) as xmin, st_ymin(bbox) as ymin, st_xmax(bbox) as xmax, st_ymax(bbox) as ymax`;

  // Districts only pick which detailed files to read, and every district within 2 km of the
  // point is read (src/lib/map/nearme.ts), so their outlines can be coarse: 440 m + 1.1 km.
  const districts = await sql<Row[]>`
    select ${columns}, st_asgeojson(st_simplifypreservetopology(geom_z6, 0.01), 4) as g from pub.place
     where tier = 'district' and status = 'current' order by place_id`;
  // Upazilas decide what is selected: their 55 m outlines as they are. A union is only named as a
  // hint, so its outline is thinned by another 45 m.
  const local = await sql<Row[]>`
    select ${columns},
           st_asgeojson(case when tier in ('union', 'pourashava') then st_simplifypreservetopology(geom_z9, 0.0004) else geom_z9 end, 4) as g
      from pub.place
     where tier in ('upazila', 'city_corporation', 'union', 'pourashava') and status = 'current' and geom_z9 is not null
     order by district_id, place_id`;
  const tree = await sql<Row[]>`
    select ${columns}, null::text as g from pub.place
     where tier in ('division', 'district', 'upazila', 'city_corporation') and status = 'current'
     order by place_id`;

  const files = new Map<string, string>();
  files.set('districts.json', json({ v: GEO_FORMAT, places: districts.map((r) => toPlace(r, true)) }));
  files.set('places.json', json({ v: GEO_FORMAT, places: tree.map((r) => toPlace(r, false)) }));
  const byDistrict = new Map<string, Row[]>();
  for (const row of local) {
    if (!row.district_id) continue;
    byDistrict.set(row.district_id, [...(byDistrict.get(row.district_id) ?? []), row]);
  }
  for (const d of districts) files.set(`d/${d.place_id}.json`, json({ v: GEO_FORMAT, places: (byDistrict.get(d.place_id) ?? []).map((r) => toPlace(r, true)) }));

  const hash = createHash('sha256');
  for (const [name, body] of [...files].sort(([a], [b]) => a.localeCompare(b))) hash.update(name).update(body);
  const version = hash.digest('hex').slice(0, 10);
  const dir = join(PUBLIC_DIR, version);

  await mkdir(join(dir, 'd'), { recursive: true });
  let raw = 0;
  let gz = 0;
  const sizes: Record<string, { raw: number; gzip: number }> = {};
  for (const [name, body] of files) {
    await writeFile(join(dir, name), body);
    const size = { raw: Buffer.byteLength(body), gzip: gzipSync(body, { level: 6 }).byteLength };
    sizes[name] = size;
    raw += size.raw;
    gz += size.gzip;
  }
  for (const old of await readdir(PUBLIC_DIR)) {
    if (old !== version && /^[0-9a-f]{10}$/.test(old)) await rm(join(PUBLIC_DIR, old), { recursive: true });
  }

  const districtSizes = [...files.keys()].filter((n) => n.startsWith('d/')).map((n) => sizes[n].gzip);
  const median = districtSizes.sort((a, b) => a - b)[Math.floor(districtSizes.length / 2)];
  const largest = Math.max(...districtSizes);
  await writeFile(
    MODULE,
    `// Written by scripts/build-nearme.ts — do not edit. Where the browser finds the place outlines
// for "near me" and the place list for the picker (public/geo/${version}/).

export const GEO_DIR = '/geo/${version}';

/** Gzipped sizes measured when they were written, in bytes. */
export const GEO_SIZES = {
  districts: ${sizes['districts.json'].gzip},
  places: ${sizes['places.json'].gzip},
  districtMedian: ${median},
  districtLargest: ${largest},
} as const;
`,
  );

  const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
  console.log(`public/geo/${version}: ${files.size} files, ${kb(raw)} raw, ${kb(gz)} gzipped`);
  console.log(`  districts.json ${kb(sizes['districts.json'].raw)} (${kb(sizes['districts.json'].gzip)} gz)`);
  console.log(`  places.json    ${kb(sizes['places.json'].raw)} (${kb(sizes['places.json'].gzip)} gz)`);
  console.log(`  d/<district>   median ${kb(median)} gz, largest ${kb(largest)} gz`);
  console.log(`  near me downloads: ${kb(sizes['districts.json'].gzip + median)} gz for a typical district`);
}

main()
  .then(() => sql.end())
  .catch(async (error) => {
    console.error(error);
    await sql.end({ timeout: 1 });
    process.exit(1);
  });
