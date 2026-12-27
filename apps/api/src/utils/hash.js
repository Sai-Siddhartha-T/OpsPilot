import crypto from 'node:crypto';

/**
 * Deterministic JSON serializer matching JSON.stringify / MongoDB round-trip semantics:
 * omits object properties whose value is `undefined` and converts `undefined` array
 * elements to `null` so hashes remain stable after persistence.
 */
export function canonicalJson(value) {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value.toJSON === 'function') return canonicalJson(value.toJSON());
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export function computePayloadHash(payload) {
  return crypto.createHash('sha256').update(canonicalJson(payload ?? {})).digest('hex');
}
