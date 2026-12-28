import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AuditLog } from './models/identity.js';
import { ToolExecution } from './models/toolExecution.js';
import { reconcileAmbiguousExecution } from './services/reconciliation.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

const app = createApp();

describe('Ambiguous External Write Reconciliation', () => {
  beforeAll(async () => {
    await connectIsolatedTestDb('reconciliation');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  async function seedOrg(label) {
    const suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: `Recon ${label}`,
      email: `recon-${label}-${suffix}@ops.dev`,
      password: 'Password123!Strong',
      orgName: `Recon Org ${label} ${suffix}`,
    });
    expect(reg.status).toBe(201);
    return reg.body;
  }

  it('resolves applied -> succeeded, not_applied -> failed (retryAllowed: true), indeterminate -> stays ambiguous', async () => {
    const orgA = await seedOrg('A');
    const orgB = await seedOrg('B');

    const [appliedExec, absentExec, unknownExec] = await ToolExecution.create([
      {
        orgId: orgA.organization.id, userId: orgA.user.id, toolName: 'github.create_pr',
        category: 'github', operation: 'write', risk: 'R3', status: 'ambiguous',
        source: 'api', idempotencyKey: `rec-app-${crypto.randomUUID()}`,
      },
      {
        orgId: orgA.organization.id, userId: orgA.user.id, toolName: 'github.create_pr',
        category: 'github', operation: 'write', risk: 'R3', status: 'ambiguous',
        source: 'api', idempotencyKey: `rec-abs-${crypto.randomUUID()}`,
      },
      {
        orgId: orgA.organization.id, userId: orgA.user.id, toolName: 'github.sync_now',
        category: 'github', operation: 'write', risk: 'R2', status: 'ambiguous',
        source: 'api', idempotencyKey: `rec-unk-${crypto.randomUUID()}`,
      },
    ]);

    // List endpoint returns all 3 ambiguous executions for Org A
    const listRes = await request(app)
      .get('/api/v1/jarvis/executions/ambiguous')
      .set('Authorization', `Bearer ${orgA.accessToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(3);

    // Cross-tenant reconcile blocked with 404
    const crossRes = await request(app)
      .post(`/api/v1/jarvis/executions/${appliedExec._id}/reconcile`)
      .set('Authorization', `Bearer ${orgB.accessToken}`)
      .send({ outcome: 'applied', externalRef: 'pr#99' });
    expect(crossRes.status).toBe(404);

    // Applied -> succeeded via probe
    const rApplied = await reconcileAmbiguousExecution({
      orgId: orgA.organization.id,
      executionId: appliedExec._id,
      actorId: orgA.user.id,
      externalLookup: async () => ({ outcome: 'applied', externalRef: 'pr#42', note: 'PR found on GitHub' }),
    });
    expect(rApplied.status).toBe('succeeded');
    expect(rApplied.reconciliation.state).toBe('applied');
    expect(rApplied.reconciliation.externalRef).toBe('pr#42');
    expect(rApplied.reconciliation.retryAllowed).toBe(false);

    // Not applied -> failed with retryAllowed: true via HTTP API
    const absentRes = await request(app)
      .post(`/api/v1/jarvis/executions/${absentExec._id}/reconcile`)
      .set('Authorization', `Bearer ${orgA.accessToken}`)
      .send({ outcome: 'not_applied', note: 'Confirmed absent on GitHub' });
    expect(absentRes.status).toBe(200);
    expect(absentRes.body.data.status).toBe('failed');
    expect(absentRes.body.data.reconciliation.retryAllowed).toBe(true);

    // Indeterminate stays ambiguous with retryAllowed: false
    const rUnknown = await reconcileAmbiguousExecution({
      orgId: orgA.organization.id,
      executionId: unknownExec._id,
      actorId: orgA.user.id,
    });
    expect(rUnknown.status).toBe('ambiguous');
    expect(rUnknown.reconciliation.retryAllowed).toBe(false);

    // Immutable audit trail created
    const audits = await AuditLog.countDocuments({
      orgId: orgA.organization.id,
      action: 'jarvis.execution.reconciled',
    });
    expect(audits).toBe(3);
  });
});
