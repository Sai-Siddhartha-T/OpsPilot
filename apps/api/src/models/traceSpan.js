import mongoose from 'mongoose';

const traceSpanSchema = new mongoose.Schema(
  {
    orgId: { type: String, default: null },
    traceId: { type: String, required: true, index: true },
    spanId: { type: String, required: true },
    parentSpanId: { type: String, default: null },
    name: { type: String, required: true },
    service: { type: String, default: 'opspilot-api' },
    method: { type: String, default: null },
    path: { type: String, default: null },
    statusCode: { type: Number, default: null },
    durationMs: { type: Number, default: 0 },
    status: { type: String, enum: ['ok', 'error'], default: 'ok' },
    attributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    expireAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
traceSpanSchema.index({ orgId: 1, createdAt: -1 });
traceSpanSchema.index({ traceId: 1, createdAt: 1 });
traceSpanSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export const TraceSpan =
  mongoose.models.TraceSpan || mongoose.model('TraceSpan', traceSpanSchema);
