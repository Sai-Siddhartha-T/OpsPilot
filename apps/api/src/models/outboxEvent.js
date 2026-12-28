import mongoose, { Schema } from 'mongoose';

const outboxEventSchema = new Schema({
  eventId: { type: String, required: true, unique: true },
  schemaVersion: { type: Number, required: true, default: 1 },
  orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
  entityType: { type: String, required: true, maxlength: 80 },
  entityId: { type: String, required: true, maxlength: 128 },
  entityVersion: { type: Number, required: true, default: 1, min: 1 },
  eventType: { type: String, required: true, maxlength: 120 },
  correlationId: { type: String, default: null, maxlength: 128 },
  occurredAt: { type: Date, required: true, default: Date.now },
  metadata: { type: Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ['pending', 'publishing', 'published', 'dead_letter'], default: 'pending', required: true },
  attempts: { type: Number, default: 0, min: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  leaseOwner: { type: String, default: null },
  leaseExpiresAt: { type: Date, default: null },
  publishedAt: { type: Date, default: null },
  expireAt: { type: Date, default: null },
  lastErrorCode: { type: String, default: null, maxlength: 80 },
}, { timestamps: true });

outboxEventSchema.index({ orgId: 1, occurredAt: 1, eventId: 1 });
outboxEventSchema.index({ status: 1, nextAttemptAt: 1, occurredAt: 1 });
outboxEventSchema.index({ leaseExpiresAt: 1 });
outboxEventSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export const OutboxEvent = mongoose.models.OutboxEvent || mongoose.model('OutboxEvent', outboxEventSchema);
