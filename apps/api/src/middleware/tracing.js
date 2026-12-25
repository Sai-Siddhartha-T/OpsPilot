import crypto from 'node:crypto';

/**
 * Lightweight W3C Trace Context middleware (`traceparent: 00-<traceId>-<spanId>-01`).
 * Enables cross-service correlation across Express -> FastAPI -> LangGraph -> Socket.IO
 * without requiring an external collector process during local tests.
 */
export function parseTraceparent(header) {
  if (typeof header === 'string') {
    const parts = header.trim().split('-');
    if (parts.length === 4 && parts[1].length === 32 && parts[2].length === 16) {
      return { traceId: parts[1], parentSpanId: parts[2], flags: parts[3] };
    }
  }
  return {
    traceId: crypto.randomBytes(16).toString('hex'),
    parentSpanId: null,
    flags: '01',
  };
}

export function traceContextMiddleware(req, res, next) {
  const incoming = parseTraceparent(req.headers.traceparent);
  const spanId = crypto.randomBytes(8).toString('hex');
  const traceparent = `00-${incoming.traceId}-${spanId}-${incoming.flags}`;

  req.traceContext = {
    traceId: incoming.traceId,
    spanId,
    parentSpanId: incoming.parentSpanId,
    traceparent,
  };
  res.setHeader('x-trace-id', incoming.traceId);
  next();
}
