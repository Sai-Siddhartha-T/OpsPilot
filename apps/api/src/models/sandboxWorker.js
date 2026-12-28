import mongoose from 'mongoose';

const sandboxWorkerSchema = new mongoose.Schema(
  {
    workerId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    isolationRuntime: {
      type: String,
      enum: ['gvisor', 'firecracker', 'rootless-container'],
      required: true,
    },
    isolationVerified: { type: Boolean, default: false },
    attestationStatus: {
      type: String,
      enum: ['unverified', 'verified'],
      default: 'unverified',
    },
    status: {
      type: String,
      enum: ['online', 'draining', 'offline'],
      default: 'online',
    },
    tokenHash: { type: String, required: true, unique: true },
    completionKeyHex: { type: String, required: true, select: false },
    capabilities: [{ type: String }],
    maxConcurrency: { type: Number, default: 2, min: 1, max: 32 },
    activeJobs: { type: Number, default: 0, min: 0 },
    lastScheduledOrgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null },
    lastHeartbeatAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const SandboxWorker =
  mongoose.models.SandboxWorker || mongoose.model('SandboxWorker', sandboxWorkerSchema);
