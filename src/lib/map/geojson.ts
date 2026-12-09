// The little GeoJSON the map code passes around (the project has no @types/geojson; MapLibre's own
// declarations refer to it without shipping it).

export interface GeoGeometry {
  type: string;
  coordinates?: unknown;
}

export interface GeoFeature {
  type: 'Feature';
  properties: Record<string, unknown> | null;
  geometry: GeoGeometry | null;
}

export interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

export type GeoData = GeoFeature | GeoFeatureCollection;
