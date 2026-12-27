import mongoose from 'mongoose';

const sandboxJobSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    codingSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CodingSession', default: null },
    correlationId: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    repoFullName: { type: String, required: true },
    command: {
      type: String,
      enum: ['inspect', 'test', 'build', 'lint', 'static_analysis', 'diff'],
      required: true,
    },
    status: {
      type: String,
      enum: ['queued', 'dispatched', 'running', 'succeeded', 'failed', 'timed_out', 'cancelled'],
      default: 'queued',
    },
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
    completionNonce: { type: String, default: null },
    outputHash: { type: String, default: null },
    sanitizedOutput: { type: String, default: '' },
    exitCode: { type: Number, default: null },
    cancelRequestedAt: { type: Date, default: null },
    cancelReason: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
sandboxJobSchema.index({ orgId: 1, idempotencyKey: 1 }, { unique: true });
sandboxJobSchema.index({ orgId: 1, createdAt: -1 });
sandboxJobSchema.index({ assignedWorkerId: 1, status: 1, leaseExpiresAt: 1 });

export const SandboxJob =
  mongoose.models.SandboxJob || mongoose.model('SandboxJob', sandboxJobSchema);
