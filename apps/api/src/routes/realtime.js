import { Router } from 'express';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { OutboxEvent } from '../models/outboxEvent.js';
import { decodeOutboxCursor, encodeOutboxCursor } from '../services/outbox.js';
import { Errors } from '../utils/errors.js';

export const realtimeRouter = Router();
realtimeRouter.use(requireAuth, requireTenant);

realtimeRouter.get('/events', requirePermission('org:read'), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 100);
    const cursor = decodeOutboxCursor(req.query.cursor);
    if (req.query.cursor && !cursor) throw Errors.badRequest('Invalid realtime event cursor');
    const filter = { orgId: req.tenant.orgId };
    if (cursor) {
      filter.$or = [
        { occurredAt: { $gt: cursor.occurredAt } },
        { occurredAt: cursor.occurredAt, eventId: { $gt: cursor.eventId } },
      ];
    }
    const events = await OutboxEvent.find(filter)
      .sort({ occurredAt: 1, eventId: 1 })
      .limit(limit)
      .select('eventId schemaVersion orgId entityType entityId entityVersion eventType correlationId occurredAt metadata')
      .lean();
    const nextCursor = events.length ? encodeOutboxCursor(events[events.length - 1]) : req.query.cursor || null;
    res.json({
      data: {
        events: events.map((event) => ({ ...event, orgId: String(event.orgId) })),
        cursor: nextCursor,
      },
    });
  } catch (err) {
    next(err);
  }
});
