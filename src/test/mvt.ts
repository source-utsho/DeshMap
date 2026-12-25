// Reads a vector tile for the tests: which layers, how many features, what each one carries, and the
// first point of its geometry in tile units (vector-tile-spec 2.1). Enough to say what a tile gives
// away; not a renderer's decoder.

export interface MvtFeature {
  hasId: boolean;
  props: Record<string, unknown>;
  /** 1 point, 2 line, 3 polygon */
  type: number;
  start: [number, number] | null;
}
export interface MvtLayer {
  name: string;
  extent: number;
  /** Every property name in the layer, used or not. */
  keys: string[];
  features: MvtFeature[];
}

type Field = { no: number; value: number; bytes: Uint8Array };

function varint(b: Uint8Array, at: number): [number, number] {
  let value = 0;
  let scale = 1;
  for (let i = at; ; i++) {
    value += (b[i] & 0x7f) * scale;
    scale *= 128;
    if (b[i] < 0x80) return [value, i + 1];
  }
}

function* fields(b: Uint8Array): Generator<Field> {
  const none = new Uint8Array();
  for (let at = 0; at < b.length; ) {
    const [tag, next] = varint(b, at);
    const wire = tag % 8;
    const no = Math.floor(tag / 8);
    if (wire === 0) {
      const [value, end] = varint(b, next);
      yield { no, value, bytes: none };
      at = end;
    } else {
      const [size, start] = wire === 2 ? varint(b, next) : [wire === 1 ? 8 : 4, next];
      if (wire !== 1 && wire !== 2 && wire !== 5) throw new Error(`mvt: wire type ${wire}`);
      yield { no, value: 0, bytes: b.subarray(start, start + size) };
      at = start + size;
    }
  }
}

function packed(b: Uint8Array): number[] {
  const out: number[] = [];
  for (let at = 0; at < b.length; ) {
    const [value, next] = varint(b, at);
    out.push(value);
    at = next;
  }
  return out;
}

const zigzag = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);

function valueOf(b: Uint8Array): unknown {
  const [f] = fields(b);
  if (f.no === 1) return new TextDecoder().decode(f.bytes);
  const view = new DataView(f.bytes.buffer, f.bytes.byteOffset, f.bytes.byteLength);
  if (f.no === 2) return view.getFloat32(0, true);
  if (f.no === 3) return view.getFloat64(0, true);
  if (f.no === 6) return zigzag(f.value);
  return f.no === 7 ? f.value === 1 : f.value;
}

export function readTile(tile: Uint8Array): MvtLayer[] {
  const layers: MvtLayer[] = [];
  for (const l of fields(tile)) {
    if (l.no !== 3) continue;
    const layer: MvtLayer = { name: '', extent: 4096, keys: [], features: [] };
    const values: unknown[] = [];
    const raw: Uint8Array[] = [];
    for (const f of fields(l.bytes)) {
      if (f.no === 1) layer.name = new TextDecoder().decode(f.bytes);
      else if (f.no === 2) raw.push(f.bytes);
      else if (f.no === 3) layer.keys.push(new TextDecoder().decode(f.bytes));
      else if (f.no === 4) values.push(valueOf(f.bytes));
      else if (f.no === 5) layer.extent = f.value;
    }
    for (const bytes of raw) {
      const feature: MvtFeature = { hasId: false, props: {}, type: 0, start: null };
      for (const f of fields(bytes)) {
        if (f.no === 1) feature.hasId = true;
        else if (f.no === 3) feature.type = f.value;
        else if (f.no === 2) {
          const tags = packed(f.bytes);
          for (let i = 0; i < tags.length; i += 2) feature.props[layer.keys[tags[i]]] = values[tags[i + 1]];
        } else if (f.no === 4) {
          const g = packed(f.bytes);
          if (g.length >= 3) feature.start = [zigzag(g[1]), zigzag(g[2])];
        }
      }
      layer.features.push(feature);
    }
    layers.push(layer);
  }
  return layers;
}
