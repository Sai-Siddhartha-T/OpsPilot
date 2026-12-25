import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { Membership } from './models/identity.js';
describe('OpsPilot API — Phase 1 (Auth, Tenancy, RBAC, Engineering)', () => {
    let mongoServer;
    const app = createApp();
    beforeAll(async () => {
        mongoServer = await MongoMemoryServer.create();
        await connectDatabase(mongoServer.getUri());
    });
    afterAll(async () => {
        await disconnectDatabase();
        if (mongoServer) {
            await mongoServer.stop();
        }
    });
    it('responds ok on GET /health', async () => {
        const res = await request(app).get('/health');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('ok');
        expect(res.body.service).toBe('opspilot-api');
    });
    it('enforces auth, strict tenant isolation, RBAC, and issue-key generation', async () => {
        // 1. Register Org A owner
        const regA = await request(app).post('/api/v1/auth/register').send({
            email: 'alice@orga.dev',
            password: 'StrongPassword123!',
            name: 'Alice Owner',
            orgName: 'Org Alpha',
        });
        expect(regA.status).toBe(201);
        const tokenA = regA.body.accessToken;
        const orgAId = regA.body.organization.id;
        const wsAId = regA.body.workspace.id;
        // 2. Register Org B owner
        const regB = await request(app).post('/api/v1/auth/register').send({
            email: 'bob@orgb.dev',
            password: 'StrongPassword123!',
            name: 'Bob Owner',
            orgName: 'Org Beta',
        });
        expect(regB.status).toBe(201);
        const tokenB = regB.body.accessToken;
        // 3. Org A creates a project, sprint, and work item
        const projRes = await request(app)
            .post('/api/v1/projects')
            .set('Authorization', `Bearer ${tokenA}`)
            .send({ workspaceId: wsAId, name: 'Core Platform', key: 'OPS' });
        expect(projRes.status).toBe(201);
        const projectId = projRes.body.data._id;
        const sprintRes = await request(app)
            .post('/api/v1/sprints')
            .set('Authorization', `Bearer ${tokenA}`)
            .send({ projectId, name: 'Sprint 1', status: 'active' });
        expect(sprintRes.status).toBe(201);
        const sprintId = sprintRes.body.data._id;
        const itemRes = await request(app)
            .post('/api/v1/work-items')
            .set('Authorization', `Bearer ${tokenA}`)
            .send({
            projectId,
            sprintId,
            type: 'story',
            title: 'Build multi-agent LangGraph supervisor',
            status: 'in_progress',
            priority: 'high',
            storyPoints: 5,
        });
        expect(itemRes.status).toBe(201);
        expect(itemRes.body.data.issueKey).toBe('OPS-1');
        // 4. Tenant Isolation: Org B cannot read Org A's projects or spoof x-org-id
        const spoofRes = await request(app)
            .get('/api/v1/projects')
            .set('Authorization', `Bearer ${tokenB}`)
            .set('x-org-id', orgAId);
        expect(spoofRes.status).toBe(403);
        const orgBProjects = await request(app)
            .get('/api/v1/projects')
            .set('Authorization', `Bearer ${tokenB}`);
        expect(orgBProjects.status).toBe(200);
        expect(orgBProjects.body.data).toHaveLength(0);
        // 5. RBAC: Demote Bob in Org B to viewer and verify project creation is blocked
        await Membership.updateOne({ orgId: regB.body.organization.id }, { $set: { role: 'viewer' } });
        const deniedCreate = await request(app)
            .post('/api/v1/projects')
            .set('Authorization', `Bearer ${tokenB}`)
            .send({ workspaceId: regB.body.workspace.id, name: 'Blocked', key: 'BLK' });
        expect(deniedCreate.status).toBe(403);
        const deniedAudit = await request(app)
            .get('/api/v1/orgs/audit-logs')
            .set('Authorization', `Bearer ${tokenB}`);
        expect(deniedAudit.status).toBe(403);
        // 6. Org A owner can read audit logs
        const auditRes = await request(app)
            .get('/api/v1/orgs/audit-logs')
            .set('Authorization', `Bearer ${tokenA}`);
        expect(auditRes.status).toBe(200);
        expect(auditRes.body.data.length).toBeGreaterThanOrEqual(3);
    });
});
