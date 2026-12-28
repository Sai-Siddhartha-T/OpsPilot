import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, WorkItem } from './models/engineering.js';
import { registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import { computePercentiles } from './utils/resilience.js';

describe('P2 — Concurrent Multi-Org & Large-Workspace Performance Benchmark', () => {
  const app = createApp();
  const orgs = [];

  beforeAll(async () => {
    await connectIsolatedTestDb('perf_multiorg');
    await Promise.all([Project.init(), WorkItem.init()]);

    // Seed 5 concurrent organizations × 200 work items each (1,000 total docs)
    for (let i = 0; i < 5; i++) {
      const tag = uniqueTag(`perf-org-${i}`);
      const owner = await registerOrg(app, tag);
      const wsRes = await request(app)
        .post('/api/v1/orgs/workspaces')
        .set('Authorization', `Bearer ${owner.token}`)
        .set('x-org-id', owner.orgId)
        .send({ name: `Large WS ${i}`, slug: `large-ws-${tag}` });
      const wsId = wsRes.body.data._id;
      const proj = await Project.create({
        orgId: owner.orgId,
        workspaceId: wsId,
        name: `Scale Project ${i}`,
        key: `SP${i}`,
        createdBy: owner.userId,
      });

      const items = Array.from({ length: 200 }, (_, idx) => ({
        orgId: owner.orgId,
        workspaceId: wsId,
        projectId: proj._id,
        issueKey: `SP${i}-${idx + 1}`,
        title: `Org${i} Scale Item ${idx + 1}`,
        type: idx % 4 === 0 ? 'bug' : 'task',
        priority: idx % 5 === 0 ? 'high' : 'medium',
        status: idx % 3 === 0 ? 'in_progress' : 'todo',
        reporterId: owner.userId,
      }));
      await WorkItem.insertMany(items);
      orgs.push({ ...owner, idx: i, expectedPrefix: `SP${i}-` });
    }
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('handles 50 concurrent cross-org queries with zero leakage and healthy latency', async () => {
    const latencies = [];
    const requests = Array.from({ length: 50 }, async (_, n) => {
      const org = orgs[n % orgs.length];
      const t0 = performance.now();
      const res = await request(app)
        .post('/api/v1/jarvis/tools/execute')
        .set('Authorization', `Bearer ${org.token}`)
        .set('x-org-id', org.orgId)
        .send({ toolName: 'workitem.list', args: { limit: 50 } });
      latencies.push(performance.now() - t0);
      return { res, org };
    });

    const results = await Promise.all(requests);
    for (const { res, org } of results) {
      expect(res.status).toBe(200);
      const items = res.body.data?.data?.items || [];
      expect(items.length).toBeGreaterThan(0);
      // Zero cross-tenant leakage across all 1,000 documents
      expect(items.every((it) => String(it.issueKey).startsWith(org.expectedPrefix))).toBe(true);
    }

    const metrics = computePercentiles(latencies);
    console.info('[BENCHMARK:MULTIORG_50_CONCURRENT]', JSON.stringify(metrics));
    expect(metrics.p95Ms).toBeLessThan(2000);
  });
});
