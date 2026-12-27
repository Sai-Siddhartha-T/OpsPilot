import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLog } from './models/identity.js';
import {
  cancelSandboxJob,
  enqueueSandboxJob,
  sanitizeSandboxOutput,
  signSandboxPayload,
  verifySandboxSignature,
} from './services/sandboxQueue.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('Milestone 5 — Isolated Remote Sandbox Queue Contract', () => {
  const SECRET = 'm5-sandbox-signing-secret-32chars';

  beforeAll(async () => {
    await connectIsolatedTestDb('m5_sandbox_contract');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('signs job payloads with HMAC-SHA256 and rejects tampered signatures', () => {
    const payload = { orgId: 'o1', repoFullName: 'org/repo', command: 'test' };
    const sig = signSandboxPayload(payload, SECRET);
    expect(verifySandboxSignature(payload, sig, SECRET)).toBe(true);
    expect(verifySandboxSignature({ ...payload, command: 'build' }, sig, SECRET)).toBe(false);
    expect(verifySandboxSignature(payload, 'deadbeef', SECRET)).toBe(false);
  });

  it('sanitizes ANSI escape sequences and redacts credentials in runner output', () => {
    const dirty = '\u001b[31mError\u001b[0m token=ghp_123456789012345678901234567890';
    const clean = sanitizeSandboxOutput(dirty);
    expect(clean).not.toContain('\u001b');
    expect(clean).not.toContain('ghp_1234567890');
    expect(clean).toContain('[REDACTED]');
  });

  it('enforces idempotency, egressPolicy=none, tenant-scoped cancellation, and audit logging', async () => {
    const orgA = new mongoose.Types.ObjectId();
    const orgB = new mongoose.Types.ObjectId();
    const userA = new mongoose.Types.ObjectId();

    const first = await enqueueSandboxJob({
      orgId: orgA,
      requestedByUserId: userA,
      repoFullName: 'org/demo',
      command: 'test',
      idempotencyKey: 'idem-001',
      signingSecret: SECRET,
    });
    expect(first.duplicate).toBe(false);
    expect(first.job.limits.egressPolicy).toBe('none');
    expect(first.job.limits.readOnlyRootfs).toBe(true);

    const dup = await enqueueSandboxJob({
      orgId: orgA,
      requestedByUserId: userA,
      repoFullName: 'org/demo',
      command: 'test',
      idempotencyKey: 'idem-001',
      signingSecret: SECRET,
    });
    expect(dup.duplicate).toBe(true);
    expect(String(dup.job._id)).toBe(String(first.job._id));

    // Cross-tenant cancel rejected
    await expect(
      cancelSandboxJob({ orgId: orgB, jobId: first.job._id, actorId: userA })
    ).rejects.toThrow();

    // Authorized tenant cancel succeeds and writes audit log
    const cancelled = await cancelSandboxJob({
      orgId: orgA,
      jobId: first.job._id,
      actorId: userA,
    });
    expect(cancelled.status).toBe('cancelled');

    const audit = await AuditLog.findOne({
      orgId: orgA,
      action: 'sandbox.job.cancelled',
      resourceId: String(first.job._id),
    }).lean();
    expect(audit).toBeTruthy();
  });
});
