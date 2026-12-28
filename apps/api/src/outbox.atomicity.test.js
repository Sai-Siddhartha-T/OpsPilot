import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { withDatabaseTransaction } from './config/db.js';
import { Project } from './models/engineering.js';
import { OutboxEvent } from './models/outboxEvent.js';
import { createOutboxEvent, getOutboxHealthMetrics, publishOutboxBatch } from './services/outbox.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

const app = createApp();

describe('Outbox Atomicity, Crash Rollback, Replay & Duplicate-Delivery', () => {
  beforeAll(async () => {
    await connectIsolatedTestDb('outbox_atomicity');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('commits business mutation and outbox event atomically and supports cursor replay', async () => {
    const suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Outbox Tester',
      email: `outbox-${suffix}@ops.dev`,
      password: 'Password123!Strong',
      orgName: `Outbox Org ${suffix}`,
    });
    expect(reg.status).toBe(201);
    const { accessToken, organization } = reg.body;

    const wsRes = await request(app)
      .post('/api/v1/orgs/workspaces')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `Outbox WS ${suffix}`, key: `OWS${suffix.slice(-4).toUpperCase()}` });
    const wsId = wsRes.status === 201 ? wsRes.body.data._id : (
      await request(app).get('/api/v1/orgs/workspaces').set('Authorization', `Bearer ${accessToken}`)
    ).body.data[0]._id;

    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ workspaceId: wsId, name: 'Atomic Project', key: `AP${suffix.slice(-4).toUpperCase()}` });
    expect(projRes.status).toBe(201);

    const stored = await OutboxEvent.find({
      orgId: organization.id,
      entityType: 'project',
      entityId: String(projRes.body.data._id),
    }).lean();
    expect(stored.length).toBe(1);
    expect(stored[0].status).toBe('pending');

    const replay = await request(app)
      .get('/api/v1/realtime/events?limit=10')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(replay.status).toBe(200);
    expect(replay.body.data.events.some((e) => e.entityId === String(projRes.body.data._id))).toBe(true);
    expect(replay.body.data.cursor).toBeTruthy();

    const health = await getOutboxHealthMetrics();
    expect(health.pendingCount).toBeGreaterThanOrEqual(1);
    expect(health.oldestPendingAgeSeconds).toBeGreaterThanOrEqual(0);
  });

  it('rolls back both project and outbox event when transaction crashes mid-flight', async () => {
    const suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Rollback Tester',
      email: `rollback-${suffix}@ops.dev`,
      password: 'Password123!Strong',
      orgName: `Rollback Org ${suffix}`,
    });
    expect(reg.status).toBe(201);
    const { organization, user } = reg.body;
    const key = `CR${suffix.slice(-4).toUpperCase()}`;

    await expect(
      withDatabaseTransaction(async (session) => {
        const [proj] = await Project.create([{
          orgId: organization.id,
          workspaceId: organization.id,
          name: 'Should Rollback',
          key,
          createdBy: user.id,
        }], { session });
        await createOutboxEvent({
          session,
          orgId: organization.id,
          entityType: 'project',
          entityId: proj._id,
          eventType: 'entity:mutated',
        });
        throw new Error('simulated_crash_before_commit');
      })
    ).rejects.toThrow('simulated_crash_before_commit');

    const projCount = await Project.countDocuments({ orgId: organization.id, key });
    const outboxCount = await OutboxEvent.countDocuments({ orgId: organization.id, entityType: 'project' });
    expect(projCount).toBe(0);
    expect(outboxCount).toBe(0);
  });

  it('publishes concurrently without duplicate marking and reclaims expired leases', async () => {
    const suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Dup Tester',
      email: `dup-${suffix}@ops.dev`,
      password: 'Password123!Strong',
      orgName: `Dup Org ${suffix}`,
    });
    expect(reg.status).toBe(201);
    const { organization } = reg.body;

    const event = await OutboxEvent.create({
      eventId: crypto.randomUUID(),
      schemaVersion: 1,
      orgId: organization.id,
      entityType: 'project',
      entityId: `stuck-${suffix}`,
      eventType: 'entity:mutated',
      status: 'publishing',
      leaseOwner: 'dead-worker',
      leaseExpiresAt: new Date(Date.now() - 60_000),
      attempts: 1,
      occurredAt: new Date(Date.now() - 10_000),
    });

    const [p1, p2] = await Promise.all([
      publishOutboxBatch({ limit: 50 }),
      publishOutboxBatch({ limit: 50 }),
    ]);
    expect(p1 + p2).toBeGreaterThanOrEqual(1);

    const updated = await OutboxEvent.findById(event._id).lean();
    expect(updated.status).toBe('published');
    expect(updated.leaseOwner).toBeNull();
    expect(updated.attempts).toBe(2);
  });
});
