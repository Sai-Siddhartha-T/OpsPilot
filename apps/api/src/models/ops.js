import mongoose from 'mongoose';

const incidentSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true },
    severity: { type: String, enum: ['sev1', 'sev2', 'sev3', 'sev4'], default: 'sev2' },
    status: {
      type: String,
      enum: ['investigating', 'identified', 'monitoring', 'resolved'],
      default: 'investigating',
    },
    summary: { type: String, default: '' },
    postmortem: { type: String, default: '' },
    timeline: [
      {
        message: { type: String, required: true },
        authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    resolvedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
incidentSchema.index({ orgId: 1, status: 1, createdAt: -1 });

const releaseSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    version: { type: String, required: true, trim: true },
    environment: { type: String, enum: ['dev', 'staging', 'production'], default: 'staging' },
    status: {
      type: String,
      enum: ['draft', 'ready', 'deployed', 'rolled_back'],
      default: 'draft',
    },
    notes: { type: String, default: '' },
    checklist: [{ label: String, done: { type: Boolean, default: false } }],
    deployedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
releaseSchema.index({ orgId: 1, createdAt: -1 });

const securityFindingSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true },
    severity: { type: String, enum: ['critical', 'high', 'medium', 'low'], default: 'high' },
    source: {
      type: String,
      enum: ['sast', 'dependency', 'secret', 'rbac', 'manual'],
      default: 'manual',
    },
    status: {
      type: String,
      enum: ['open', 'in_remediation', 'mitigated', 'accepted'],
      default: 'open',
    },
    remediation: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
securityFindingSchema.index({ orgId: 1, status: 1, severity: 1 });

export const Incident = mongoose.models.Incident || mongoose.model('Incident', incidentSchema);
export const Release = mongoose.models.Release || mongoose.model('Release', releaseSchema);
export const SecurityFinding =
  mongoose.models.SecurityFinding || mongoose.model('SecurityFinding', securityFindingSchema);
