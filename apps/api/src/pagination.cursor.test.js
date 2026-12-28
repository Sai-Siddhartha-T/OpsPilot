import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, Sprint } from './models/engineering.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

const app = createApp();

describe('Bounded Cursor Pagination for Projects and Sprints', () => {
  beforeAll(async () => {
    await connectIsolatedTestDb('pagination_cursor');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('paginates projects and sprints deterministically with no gaps or duplicates and enforces org isolation', async () => {
    const suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const regA = await request(app).post('/api/v1/auth/register').send({
      name: 'Page User A',
      email: `page-a-${suffix}@ops.dev`,
      password: 'Password123!Strong',
      orgName: `Page Org A ${suffix}`,
    });
    expect(regA.status).toBe(201);
    const { accessToken: tokenA, organization: orgA, user: userA } = regA.body;

    const regB = await request(app).post('/api/v1/auth/register').send({
      name: 'Page User B',
      email: `page-b-${suffix}@ops.dev`,
      password: 'Password123!Strong',
      orgName: `Page Org B ${suffix}`,
    });
    expect(regB.status).toBe(201);
    const { accessToken: tokenB } = regB.body;

    const wsA = (await request(app).get('/api/v1/orgs/workspaces').set('Authorization', `Bearer ${tokenA}`)).body.data[0]._id;
    const baseTime = Date.now() - 60_000;

    // Seed 5 projects for Org A with distinct timestamps
    const seededProjects = await Project.insertMany(
      Array.from({ length: 5 }, (_, i) => ({
        orgId: orgA.id,
        workspaceId: wsA,
        name: `Paged Project ${i}`,
        key: `P${i}${suffix.slice(-4).toUpperCase()}`,
        createdBy: userA.id,
        createdAt: new Date(baseTime + i * 1000),
      }))
    );

    const seenIds = [];
    let cursor = null;
    for (let page = 0; page < 4; page += 1) {
      const qs = cursor ? `?limit=2&cursor=${encodeURIComponent(cursor)}` : '?limit=2';
      const res = await request(app).get(`/api/v1/projects${qs}`).set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeLessThanOrEqual(2);
      expect(res.body.pageInfo.limit).toBe(2);
      seenIds.push(...res.body.data.map((p) => String(p._id)));
      cursor = res.body.pageInfo.nextCursor;
      if (!res.body.pageInfo.hasMore) break;
    }

    const expectedIds = seededProjects.map((p) => String(p._id));
    for (const id of expectedIds) {
      expect(seenIds).toContain(id);
    }
    expect(new Set(seenIds).size).toBe(seenIds.length);

    // Clamp limit > 100 down to 100
    const clampedRes = await request(app).get('/api/v1/projects?limit=500').set('Authorization', `Bearer ${tokenA}`);
    expect(clampedRes.status).toBe(200);
    expect(clampedRes.body.pageInfo.limit).toBe(100);

    // Reject invalid cursor with 400
    const badCursor = await request(app).get('/api/v1/projects?cursor=not-valid-base64').set('Authorization', `Bearer ${tokenA}`);
    expect(badCursor.status).toBe(400);

    // Org B cannot see Org A projects
    const orgBRes = await request(app).get('/api/v1/projects?limit=10').set('Authorization', `Bearer ${tokenB}`);
    expect(orgBRes.status).toBe(200);
    expect(orgBRes.body.data.every((p) => !expectedIds.includes(String(p._id)))).toBe(true);

    // Seed 3 sprints and verify pagination
    await Sprint.insertMany(
      Array.from({ length: 3 }, (_, i) => ({
        orgId: orgA.id,
        workspaceId: wsA,
        projectId: seededProjects[0]._id,
        name: `Sprint ${i}`,
        status: 'planned',
        createdBy: userA.id,
        createdAt: new Date(baseTime + i * 1000),
      }))
    );
    const sp1 = await request(app).get('/api/v1/sprints?limit=2').set('Authorization', `Bearer ${tokenA}`);
    expect(sp1.status).toBe(200);
    expect(sp1.body.data.length).toBe(2);
    expect(sp1.body.pageInfo.hasMore).toBe(true);
    const sp2 = await request(app)
      .get(`/api/v1/sprints?limit=2&cursor=${encodeURIComponent(sp1.body.pageInfo.nextCursor)}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(sp2.status).toBe(200);
    expect(sp2.body.data.length).toBe(1);
    expect(sp2.body.pageInfo.hasMore).toBe(false);
  });
});
