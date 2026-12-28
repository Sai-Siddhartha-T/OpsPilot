import crypto from 'node:crypto';
import { OutboxEvent } from '../models/outboxEvent.js';
import { logger } from '../config/logger.js';
import { emitToRoom } from '../realtime/socket.js';

const PUBLISH_LEASE_MS = 30_000;
const MAX_ATTEMPTS = 10;
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

let publishedTotal = 0;
let failedTotal = 0;
let deadLetterTotal = 0;

function safeMetadata(input = {}) {
  const safe = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (/secret|token|password|signature|authorization|credential|private|content|prompt|output|cookie/i.test(key)) continue;
    if (typeof value === 'string') safe[key] = value.slice(0, 200);
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) safe[key] = value;
  }
  return safe;
}

export async function createOutboxEvent({
  session,
  orgId,
  entityType,
  entityId,
  entityVersion = 1,
  eventType,
  correlationId = null,
  metadata = {},
  occurredAt = new Date(),
}) {
  if (!session) throw new Error('Outbox events must be written inside the business transaction');
  const [event] = await OutboxEvent.create([{
    eventId: crypto.randomUUID(),
    schemaVersion: 1,
    orgId,
    entityType,
    entityId: String(entityId),
    entityVersion: Math.max(1, Number(entityVersion) || 1),
    eventType,
    correlationId: correlationId ? String(correlationId).slice(0, 128) : null,
    occurredAt,
    metadata: safeMetadata(metadata),
  }], { session });
  return event;
}

function toDeliveryPayload(event) {
  return {
    eventId: event.eventId,
    schemaVersion: event.schemaVersion,
    orgId: String(event.orgId),
    entityType: event.entityType,
    entityId: event.entityId,
    entityVersion: event.entityVersion,
    correlationId: event.correlationId,
    occurredAt: event.occurredAt,
    ...safeMetadata(event.metadata),
  };
}

export async function publishOutboxBatch({ limit = 50, now = new Date() } = {}) {
  const count = Math.min(Math.max(Number(limit) || 50, 1), 250);
  let published = 0;
  for (let index = 0; index < count; index += 1) {
    const owner = crypto.randomUUID();
    const event = await OutboxEvent.findOneAndUpdate(
      {
        $or: [
          { status: 'pending', nextAttemptAt: { $lte: now } },
          { status: 'publishing', leaseExpiresAt: { $lte: now } },
        ],
      },
      {
        $set: { status: 'publishing', leaseOwner: owner, leaseExpiresAt: new Date(now.getTime() + PUBLISH_LEASE_MS) },
        $inc: { attempts: 1 },
      },
      { sort: { occurredAt: 1 }, returnDocument: 'after' }
    ).lean();
    if (!event) break;
    try {
      emitToRoom(`org:${event.orgId}`, event.eventType, toDeliveryPayload(event));
      const publishedAt = new Date();
      const result = await OutboxEvent.updateOne(
        { _id: event._id, status: 'publishing', leaseOwner: owner },
        {
          $set: {
            status: 'published',
            publishedAt,
            expireAt: new Date(publishedAt.getTime() + RETENTION_MS),
            leaseOwner: null,
            leaseExpiresAt: null,
            lastErrorCode: null,
          },
        }
      );
      if (result.modifiedCount) {
        published += 1;
        publishedTotal += 1;
      }
    } catch (err) {
      const exhausted = event.attempts >= MAX_ATTEMPTS;
      failedTotal += 1;
      if (exhausted) deadLetterTotal += 1;
      const delayMs = Math.min(60_000, 500 * (2 ** Math.max(0, event.attempts - 1)));
      await OutboxEvent.updateOne(
        { _id: event._id, status: 'publishing', leaseOwner: owner },
        {
          $set: {
            status: exhausted ? 'dead_letter' : 'pending',
            nextAttemptAt: new Date(Date.now() + delayMs),
            leaseOwner: null,
            leaseExpiresAt: null,
            lastErrorCode: String(err?.code || 'PUBLISH_FAILED').slice(0, 80),
          },
        }
      );
      logger.error({ eventId: event.eventId, attempts: event.attempts, exhausted }, 'Outbox publish attempt failed');
    }
  }
  return published;
}

let publisherTimer = null;
export function startOutboxPublisher({ intervalMs = 500 } = {}) {
  if (publisherTimer) return;
  publisherTimer = setInterval(() => {
    void publishOutboxBatch().catch((err) => logger.error({ err: err?.message || err }, 'Outbox publisher pass failed'));
  }, Math.max(Number(intervalMs) || 500, 100));
  publisherTimer.unref?.();
  void publishOutboxBatch().catch((err) => logger.error({ err: err?.message || err }, 'Outbox publisher startup pass failed'));
}

export function stopOutboxPublisher() {
  if (!publisherTimer) return;
  clearInterval(publisherTimer);
  publisherTimer = null;
}

export function encodeOutboxCursor(event) {
  return Buffer.from(JSON.stringify({ occurredAt: new Date(event.occurredAt).toISOString(), eventId: event.eventId })).toString('base64url');
}

export function decodeOutboxCursor(value) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(String(value), 'base64url').toString('utf8'));
    const occurredAt = new Date(parsed.occurredAt);
    if (!parsed.eventId || !Number.isFinite(occurredAt.getTime())) return null;
    return { occurredAt, eventId: String(parsed.eventId) };
  } catch {
    return null;
  }
}

export async function getOutboxHealthMetrics({ now = new Date() } = {}) {
  const [pendingCount, deadLetterCount, oldestPending] = await Promise.all([
    OutboxEvent.countDocuments({ status: 'pending' }),
    OutboxEvent.countDocuments({ status: 'dead_letter' }),
    OutboxEvent.findOne({ status: 'pending' }).sort({ occurredAt: 1 }).select('occurredAt').lean(),
  ]);
  const oldestPendingAgeSeconds = oldestPending?.occurredAt
    ? Math.max(0, (now.getTime() - new Date(oldestPending.occurredAt).getTime()) / 1000)
    : 0;
  return {
    pendingCount,
    deadLetterCount,
    oldestPendingAgeSeconds: Number(oldestPendingAgeSeconds.toFixed(2)),
    counters: { publishedTotal, failedTotal, deadLetterTotal },
  };
}
