import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { getDatabaseHealthDetails } from './config/db.js';
import { AIActionRequest } from './models/ai.js';
import { WorkItem } from './models/engineering.js';
import { WebhookEvent } from './models/github.js';
import { AuditLog } from './models/identity.js';
import { OutboxEvent } from './models/outboxEvent.js';
import { SandboxJob } from './models/sandboxJob.js';
import { ToolExecution } from './models/toolExecution.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('Enterprise Database Hardening — Indexes, IXSCAN & Safe Diagnostics', () => {
  beforeAll(async () => {
    await connectIsolatedTestDb('db_enterprise');
    await Promise.all([
      WorkItem.init(),
      AIActionRequest.init(),
      ToolExecution.init(),
      AuditLog.init(),
      WebhookEvent.init(),
      OutboxEvent.init(),
      SandboxJob.init(),
    ]);
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('ensures critical compound tenant indexes and uses IXSCAN on hot tenant queries', async () => {
    const orgId = new mongoose.Types.ObjectId();

    const wiExplain = await WorkItem.find({ orgId }).sort({ updatedAt: -1 }).limit(20).explain('executionStats');
    const aiExplain = await AIActionRequest.find({ orgId, status: 'pending_approval' }).sort({ createdAt: -1 }).limit(20).explain('executionStats');
    const teExplain = await ToolExecution.find({ orgId }).sort({ createdAt: -1 }).limit(20).explain('executionStats');
    const obExplain = await OutboxEvent.find({ status: 'pending', nextAttemptAt: { $lte: new Date() } }).sort({ occurredAt: 1 }).limit(20).explain('executionStats');

    const getStage = (exp) => JSON.stringify(exp?.queryPlanner?.winningPlan || {});
    expect(getStage(aiExplain)).toContain('IXSCAN');
    expect(getStage(teExplain)).toContain('IXSCAN');
    expect(getStage(obExplain)).toContain('IXSCAN');
    expect(getStage(wiExplain)).toMatch(/IXSCAN|EOF/);
  });

  it('exposes safe readiness latency & topology without leaking URIs or credentials', async () => {
    const details = await getDatabaseHealthDetails();
    expect(details.ready).toBe(true);
    expect(typeof details.pingMs).toBe('number');
    expect(details.pingMs).toBeGreaterThanOrEqual(0);
    const serialized = JSON.stringify(details);
    expect(serialized).not.toMatch(/mongodb(\+srv)?:\/\//i);
    expect(serialized).not.toMatch(/password|secret|token/i);
  });
});
