import mongoose from 'mongoose';

const sandboxJobSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    codingSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CodingSession', default: null },
    correlationId: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    repoFullName: { type: String, required: true },
    repoRef: { type: String, default: 'main', trim: true },
    repoSha: { type: String, default: null, trim: true },
    checkoutMode: {
      type: String,
      enum: ['none', 'local_mirror', 'github_app_archive'],
      default: 'none',
    },
    command: {
      type: String,
      enum: ['inspect', 'test', 'build', 'lint', 'static_analysis', 'diff'],
      required: true,
    },
    schedulingPolicy: {
      type: String,
      enum: ['shared-tenant-round-robin-v1'],
      default: 'shared-tenant-round-robin-v1',
      required: true,
    },
    status: {
      type: String,
      enum: ['queued', 'dispatched', 'running', 'cancel_requested', 'succeeded', 'failed', 'timed_out', 'cancelled', 'cancel_failed'],
      default: 'queued',
    },
    eventVersion: { type: Number, default: 1, min: 1 },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1, max: 10 },
    limits: {
      memoryMb: { type: Number, default: 512, min: 64, max: 4096 },
      cpus: { type: Number, default: 1, min: 0.25, max: 4 },
      timeoutSeconds: { type: Number, default: 120, min: 5, max: 600 },
      egressPolicy: { type: String, enum: ['none'], default: 'none' },
      readOnlyRootfs: { type: Boolean, default: true },
    },
    payloadSignature: { type: String, required: true },
    manifestHash: { type: String, default: null },
    assignedWorkerId: { type: String, default: null },
    leaseId: { type: String, default: null },
    leaseExpiresAt: { type: Date, default: null },
    dispatchedAt: { type: Date, default: null },
    cancelRequestedAt: { type: Date, default: null },
    cancelAcknowledgedAt: { type: Date, default: null },
    leaseHistory: {
      type: [{
        workerId: { type: String, required: true },
        leaseId: { type: String, required: true },
        dispatchedAt: { type: Date, required: true },
        endedAt: { type: Date, required: true },
        outcome: { type: String, enum: ['requeued', 'exhausted', 'completed', 'cancelled', 'cancel_failed'], required: true },
      }],
      default: [],
    },
    completionNonce: { type: String, default: null },
    outputHash: { type: String, default: null },
    sanitizedOutput: { type: String, default: '' },
    exitCode: { type: Number, default: null },
    cancelReason: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
sandboxJobSchema.index({ orgId: 1, idempotencyKey: 1 }, { unique: true });
sandboxJobSchema.index({ orgId: 1, createdAt: -1 });
sandboxJobSchema.index({ assignedWorkerId: 1, status: 1, leaseExpiresAt: 1 });
sandboxJobSchema.index({ status: 1, leaseExpiresAt: 1, createdAt: 1 });
sandboxJobSchema.index({ status: 1, expiresAt: 1 });
sandboxJobSchema.index({ status: 1, cancelRequestedAt: 1, leaseExpiresAt: 1 });

export const SandboxJob =
  mongoose.models.SandboxJob || mongoose.model('SandboxJob', sandboxJobSchema);
