import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true },
    owner: { type: String, default: 'platform' },
    tier: { type: String, enum: ['tier0', 'tier1', 'tier2', 'tier3'], default: 'tier1' },
    health: { type: String, enum: ['healthy', 'degraded', 'down'], default: 'healthy' },
    dependencies: [{ type: String, trim: true }],
    sloTargetPct: { type: Number, default: 99.9, min: 90, max: 100 },
    currentAvailabilityPct: { type: Number, default: 99.95, min: 0, max: 100 },
  },
  { timestamps: true }
);
serviceSchema.index({ orgId: 1, name: 1 }, { unique: true });

const alertSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    fingerprint: { type: String, required: true },
    serviceName: { type: String, required: true },
    severity: { type: String, enum: ['critical', 'warning', 'info'], default: 'warning' },
    message: { type: String, required: true },
    occurrences: { type: Number, default: 1 },
    status: { type: String, enum: ['firing', 'acknowledged', 'resolved'], default: 'firing' },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
alertSchema.index({ orgId: 1, fingerprint: 1 }, { unique: true });

export const Service = mongoose.models.Service || mongoose.model('Service', serviceSchema);
export const Alert = mongoose.models.Alert || mongoose.model('Alert', alertSchema);
