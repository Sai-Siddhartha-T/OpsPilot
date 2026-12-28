import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { OutboxEvent } from './models/outboxEvent.js';
import { createOutboxEvent, publishOutboxBatch } from './services/outbox.js';
import { withDatabaseTransaction } from './config/db.js';
import { registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('Transactional realtime outbox', () => {
  const app = createApp();
  let org;
  let otherOrg;

  beforeAll(async () => {
    await connectIsolatedTestDb('realtime_outbox');
    org = await registerOrg(app, 'outbox-a');
    otherOrg = await registerOrg(app, 'outbox-b');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('requires a transaction session and rolls outbox writes back with business writes', async () => {
    await expect(createOutboxEvent({ orgId: org.orgId, entityType: 'project', entityId: 'p1', eventType: 'entity:mutated' }))
      .rejects.toThrow(/inside the business transaction/i);

    await expect(withDatabaseTransaction(async (session) => {
      await createOutboxEvent({
        session,
        orgId: org.orgId,
        entityType: 'project',
        entityId: 'rollback-project',
        eventType: 'entity:mutated',
        metadata: { category: 'projects' },
      });
      throw new Error('rollback probe');
    })).rejects.toThrow('rollback probe');
    expect(await OutboxEvent.countDocuments({ orgId: org.orgId, entityId: 'rollback-project' })).toBe(0);
  });

  it('persists safe events, publishes them, and replays pages only inside the active organization', async () => {
    await withDatabaseTransaction(async (session) => {
      await createOutboxEvent({
        session,
        orgId: org.orgId,
        entityType: 'project',
        entityId: 'project-1',
        eventType: 'entity:mutated',
        metadata: { category: 'projects', toolName: 'project.create', apiToken: 'must-not-persist' },
      });
      await createOutboxEvent({
        session,
        orgId: org.orgId,
        entityType: 'work_item',
        entityId: 'work-item-1',
        eventType: 'entity:mutated',
        metadata: { category: 'engineering', toolName: 'workitem.create' },
      });
      await createOutboxEvent({
        session,
        orgId: otherOrg.orgId,
        entityType: 'project',
        entityId: 'other-project',
        eventType: 'entity:mutated',
        metadata: { category: 'projects' },
      });
    });

    expect(await publishOutboxBatch({ limit: 10 })).toBe(3);
    const first = await request(app)
      .get('/api/v1/realtime/events?limit=1')
      .set('Authorization', `Bearer ${org.token}`);
    expect(first.status).toBe(200);
    expect(first.body.data.events).toHaveLength(1);
    expect(first.body.data.events[0].metadata.apiToken).toBeUndefined();
    expect(first.body.data.cursor).toBeTruthy();

    const next = await request(app)
      .get(`/api/v1/realtime/events?limit=10&cursor=${encodeURIComponent(first.body.data.cursor)}`)
      .set('Authorization', `Bearer ${org.token}`);
    expect(next.status).toBe(200);
    expect(next.body.data.events).toHaveLength(1);
    expect(next.body.data.events.every((event) => String(event.orgId) === String(org.orgId))).toBe(true);

    const other = await request(app)
      .get('/api/v1/realtime/events?limit=10')
      .set('Authorization', `Bearer ${otherOrg.token}`);
    expect(other.status).toBe(200);
    expect(other.body.data.events).toHaveLength(1);
    expect(other.body.data.events[0].entityId).toBe('other-project');
  });
});
