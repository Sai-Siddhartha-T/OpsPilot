/**
 * Bounded cursor pagination helpers using deterministic (createdAt, _id) ordering.
 * Keeps list queries predictable and prevents unbounded full-collection scans.
 */
export function parsePageLimit(raw, defaultLimit = 50, maxLimit = 100) {
  if (raw === undefined || raw === null || raw === '') {
    return defaultLimit;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) {
    return defaultLimit;
  }
  return Math.min(Math.floor(n), maxLimit);
}

export function encodeListCursor(doc) {
  if (!doc || !doc._id || !doc.createdAt) return null;
  const createdAt = new Date(doc.createdAt);
  if (!Number.isFinite(createdAt.getTime())) return null;
  return Buffer.from(
    JSON.stringify({ createdAt: createdAt.toISOString(), id: String(doc._id) })
  ).toString('base64url');
}

export function decodeListCursor(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const createdAt = new Date(parsed.createdAt);
    if (!parsed.id || !Number.isFinite(createdAt.getTime())) return null;
    return { createdAt, id: String(parsed.id) };
  } catch {
    return null;
  }
}

export function buildCursorFilter(baseFilter, cursor) {
  if (!cursor) return baseFilter;
  const clause = {
    $or: [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
    ],
  };
  if (Object.keys(baseFilter).length === 0) return clause;
  return { $and: [baseFilter, clause] };
}
