// The basemap's colours (docs/DESIGN.md "The map"): paper-coloured land, soft river blue, roads as
// thin warm greys. The basemap recedes so that DeshMap's own data is the only strong ink.

import type { Theme } from '../theme';

export interface MapPalette {
  /** Land, and everything outside the extract: the sheet of paper the map is printed on. */
  paper: string;
  water: string;
  /** Low-zoom land cover: barely-there tints so the delta and the hills read as a shape. */
  forest: string;
  grass: string;
  farmland: string;
  urban: string;
  park: string;
  /** Institutional land use (schools, hospitals, industry): one quiet tint, not a colour each. */
  landuse: string;
  sand: string;
  buildings: string;
  roadMinor: string;
  roadMajor: string;
  roadHighway: string;
  roadCasing: string;
  rail: string;
  boundary: string;
  boundaryCountry: string;
  /**
   * Label ink, from loudest to quietest. Every one is AA (4.5:1) against the halo it is drawn on
   * (src/lib/map/style.test.ts).
   */
  labelCountry: string;
  labelCity: string;
  /** Places outside Bangladesh: there for orientation, quieter than anything inside the country. */
  labelAbroad: string;
  labelRegion: string;
  labelSubplace: string;
  labelRoad: string;
  labelWater: string;
  halo: string;
}

export const MAP_PALETTES: Record<Theme, MapPalette> = {
  light: {
    paper: '#f6f3ea',
    water: '#c3dde6',
    forest: '#e3ead6',
    grass: '#ebeedd',
    farmland: '#f3f1e4',
    urban: '#efeadf',
    park: '#dde8d0',
    landuse: '#eeeade',
    sand: '#f1ecd9',
    buildings: '#e8e3d6',
    roadMinor: '#e2dccf',
    roadMajor: '#d3cab9',
    roadHighway: '#c4b9a4',
    roadCasing: '#f6f3ea',
    rail: '#d5cfc3',
    boundary: '#cdc3b1',
    boundaryCountry: '#8d8371',
    labelCountry: '#14201b',
    labelCity: '#2a3832',
    labelAbroad: '#6e675b',
    labelRegion: '#6e675b',
    labelSubplace: '#5f6b64',
    labelRoad: '#6f685b',
    // Water labels sit on the water colour, with a halo of it.
    labelWater: '#245f75',
    halo: '#f6f3ea',
  },
  dark: {
    paper: '#121a16',
    water: '#0f2b35',
    forest: '#14231b',
    grass: '#152019',
    farmland: '#131c17',
    urban: '#172019',
    park: '#16271d',
    landuse: '#161f1b',
    sand: '#1a2019',
    buildings: '#1a2420',
    roadMinor: '#202b26',
    roadMajor: '#2a3831',
    roadHighway: '#35453d',
    roadCasing: '#121a16',
    rail: '#27322d',
    boundary: '#33403a',
    boundaryCountry: '#66756c',
    labelCountry: '#eef3ef',
    labelCity: '#d3ddd6',
    labelAbroad: '#7f8d85',
    labelRegion: '#7f8d85',
    labelSubplace: '#9aa9a0',
    labelRoad: '#7d8b83',
    labelWater: '#6cb3cc',
    halo: '#121a16',
  },
};
