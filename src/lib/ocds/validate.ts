// Checks DeshMap's OCDS output against the official OCDS 1.1.5 schemas (vendored in ./schema, with
// the Location extension merged in the way OCDS extensions are applied: JSON Merge Patch, RFC 7386).
//
// The schemas are JSON Schema draft 4 and use only a small part of it. Rather than add a validator
// dependency for tests and the export script, this implements exactly that part, and
// validate.test.ts walks both schemas and fails if they ever use a keyword that is not implemented
// here — so a newer schema cannot be "validated" by silently skipping what it asks.

import extensionPatch from './schema/location-extension/release-schema.json' with { type: 'json' };
import packageSchemaFile from './schema/release-package-schema.json' with { type: 'json' };
import releaseSchemaFile from './schema/release-schema.json' with { type: 'json' };

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Schema = { [key: string]: Json };

export interface SchemaError {
  /** Where in the instance: "/releases/0/tender/status". */
  path: string;
  message: string;
}

/** Keywords that constrain a value; every one of them is checked below. */
export const VALIDATION_KEYWORDS = ['$ref', 'type', 'enum', 'format', 'items', 'minItems', 'minLength', 'pattern', 'patternProperties', 'properties', 'required', 'uniqueItems'] as const;

/** Keywords that only describe or organise (draft 4 annotations, and OCDS's own metadata). */
export const ANNOTATION_KEYWORDS = [
  '$schema',
  'id',
  'definitions',
  'title',
  'description',
  'default',
  'codelist',
  'openCodelist',
  'omitWhenMerged',
  'wholeListMerge',
  'versionId',
  'deprecated',
] as const;

/** RFC 7386: objects merge key by key, null deletes, anything else replaces. */
export function mergePatch(target: Json, patch: Json): Json {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const out: { [key: string]: Json } = target !== null && typeof target === 'object' && !Array.isArray(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete out[key];
    else out[key] = mergePatch(out[key] ?? null, value);
  }
  return out;
}

const RELEASE_URL = 'https://standard.open-contracting.org/schema/1__1__5/release-schema.json';

/** The release schema DeshMap publishes against: OCDS 1.1.5 with the Location extension v1.1.5. */
export const RELEASE_SCHEMA = mergePatch(releaseSchemaFile as unknown as Json, extensionPatch as unknown as Json) as Schema;
export const PACKAGE_SCHEMA = packageSchemaFile as unknown as Schema;

/* ───────────── formats ───────────── */

// RFC 3339 date-time (what draft 4's "date-time" means): a full date, a time and a zone.
const DATE_TIME = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])[Tt]([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/;
// RFC 3986 absolute URI: a scheme, then no character that a URI may never contain.
const URI = /^[A-Za-z][A-Za-z0-9+.-]*:[^\s"<>\\^`{|}]*$/;

export function isDateTime(value: string): boolean {
  if (!DATE_TIME.test(value)) return false;
  // The pattern allows day 31 of every month; the calendar does not (Date.parse would roll over).
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isUri(value: string): boolean {
  return URI.test(value);
}

/* ───────────── the checker ───────────── */

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function hasType(value: unknown, type: string): boolean {
  switch (type) {
    case 'null':
      return value === null;
    case 'array':
      return Array.isArray(value);
    case 'object':
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'string':
      return typeof value === 'string';
    case 'boolean':
      return typeof value === 'boolean';
    default:
      throw new Error(`validate: unknown JSON type "${type}"`);
  }
}

/** JSON with object keys sorted, so equal values compare equal (enum, uniqueItems). */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

const patternCache = new Map<string, RegExp>();
function regex(pattern: string): RegExp {
  let re = patternCache.get(pattern);
  if (!re) {
    // Draft 4 patterns are ECMA 262 regular expressions, unanchored.
    re = new RegExp(pattern);
    patternCache.set(pattern, re);
  }
  return re;
}

interface Context {
  /** The document a "#/…" reference points into. */
  root: Schema;
  /** Other documents by their id, for absolute references. */
  documents: Map<string, Schema>;
  errors: SchemaError[];
}

function resolve(ref: string, ctx: Context): { schema: Schema; root: Schema } {
  const [base, fragment = ''] = ref.split('#');
  const root = base ? ctx.documents.get(base) : ctx.root;
  if (!root) throw new Error(`validate: unresolved reference ${ref}`);
  let node: Json = root;
  for (const part of fragment.split('/').filter(Boolean)) {
    const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node === null || typeof node !== 'object' || Array.isArray(node) || !(key in node)) throw new Error(`validate: unresolved reference ${ref}`);
    node = (node as Schema)[key];
  }
  return { schema: node as Schema, root };
}

function check(value: unknown, schema: Schema, path: string, ctx: Context): void {
  const fail = (message: string) => ctx.errors.push({ path: path || '/', message });

  // Draft 4: an object with $ref is replaced by what it points to; its other keywords are ignored.
  if (typeof schema.$ref === 'string') {
    const { schema: target, root } = resolve(schema.$ref, ctx);
    check(value, target, path, { ...ctx, root });
    return;
  }

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? (schema.type as string[]) : [schema.type as string];
    if (!types.some((t) => hasType(value, t))) {
      fail(`must be ${types.join(' or ')}, is ${typeOf(value)}`);
      return;
    }
  }

  if (Array.isArray(schema.enum)) {
    const key = canonical(value);
    if (!schema.enum.some((option) => canonical(option) === key)) fail(`must be one of ${schema.enum.map((o) => JSON.stringify(o)).join(', ')}`);
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && [...value].length < schema.minLength) fail(`must be at least ${schema.minLength} characters`);
    if (typeof schema.pattern === 'string' && !regex(schema.pattern).test(value)) fail(`must match ${schema.pattern}`);
    if (schema.format === 'date-time' && !isDateTime(value)) fail('must be an RFC 3339 date-time');
    if (schema.format === 'uri' && !isUri(value)) fail('must be an absolute URI');
    if (typeof schema.format === 'string' && schema.format !== 'date-time' && schema.format !== 'uri') throw new Error(`validate: format "${schema.format}" is not implemented`);
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) fail(`must have at least ${schema.minItems} items`);
    if (schema.uniqueItems === true) {
      const seen = new Set<string>();
      value.forEach((item, i) => {
        const key = canonical(item);
        if (seen.has(key)) fail(`item ${i} repeats an earlier item`);
        seen.add(key);
      });
    }
    if (schema.items !== undefined) {
      if (Array.isArray(schema.items) || schema.items === null || typeof schema.items !== 'object') throw new Error('validate: only a single "items" schema is implemented');
      value.forEach((item, i) => check(item, schema.items as Schema, `${path}/${i}`, ctx));
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (Array.isArray(schema.required)) {
      for (const key of schema.required as string[]) if (!(key in obj)) fail(`must have "${key}"`);
    }
    const properties = (schema.properties ?? {}) as Record<string, Schema>;
    const patterns = Object.entries((schema.patternProperties ?? {}) as Record<string, Schema>);
    for (const [key, child] of Object.entries(obj)) {
      if (child === undefined) continue;
      const childPath = `${path}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;
      if (key in properties) check(child, properties[key], childPath, ctx);
      for (const [pattern, sub] of patterns) if (regex(pattern).test(key)) check(child, sub, childPath, ctx);
    }
  }
}

/** Every error of `value` against `schema` (empty when valid). `documents` resolves absolute $refs. */
export function validateAgainst(value: unknown, schema: Schema, documents: Map<string, Schema> = new Map()): SchemaError[] {
  const ctx: Context = { root: schema, documents, errors: [] };
  check(value, schema, '', ctx);
  return ctx.errors;
}

const DOCUMENTS = new Map<string, Schema>([[RELEASE_URL, RELEASE_SCHEMA]]);

/** Errors of one release against OCDS 1.1.5 + the Location extension. */
export function validateRelease(release: unknown): SchemaError[] {
  return validateAgainst(release, RELEASE_SCHEMA, DOCUMENTS);
}

/** Errors of a release package: the package schema, with each release against the release schema above. */
export function validateReleasePackage(pkg: unknown): SchemaError[] {
  return validateAgainst(pkg, PACKAGE_SCHEMA, DOCUMENTS);
}

/** "path: message" lines, for test failures and the export script's log. */
export function formatErrors(errors: SchemaError[], max = 20): string {
  const lines = errors.slice(0, max).map((e) => `${e.path}: ${e.message}`);
  if (errors.length > max) lines.push(`… and ${errors.length - max} more`);
  return lines.join('\n');
}
