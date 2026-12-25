import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { TraceSpan } from '../models/traceSpan.js';

/**
 * Lightweight W3C Trace Context middleware (`traceparent: 00-<traceId>-<spanId>-01`).
 * Persists sanitized HTTP spans asynchronously (fire-and-forget) when MongoDB is connected
 * so engineers can inspect execution waterfalls in Trace Explorer without blocking requests.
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
  const startedAt = Date.now();

  req.traceContext = {
    traceId: incoming.traceId,
    spanId,
    parentSpanId: incoming.parentSpanId,
    traceparent,
  };
  res.setHeader('x-trace-id', incoming.traceId);

  res.on('finish', () => {
    // Only persist API spans when DB is connected (never block or fail HTTP responses)
    if (mongoose.connection.readyState !== 1) return;
    const rawPath = (req.originalUrl || req.url || '').split('?')[0];
    if (rawPath === '/health' || rawPath === '/ready' || rawPath === '/metrics') return;
    const expireAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    void TraceSpan.create({
      orgId: req.tenant?.orgId ? String(req.tenant.orgId) : null,
      traceId: incoming.traceId,
      spanId,
      parentSpanId: incoming.parentSpanId,
      name: `${req.method} ${rawPath}`,
      service: 'opspilot-api',
      method: req.method,
      path: rawPath,
      statusCode: res.statusCode,
      durationMs: Math.max(0, Date.now() - startedAt),
      status: res.statusCode >= 400 ? 'error' : 'ok',
      attributes: {
        requestId: req.requestId || null,
      },
      expireAt,
    }).catch(() => {});
  });

  next();
}
