import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { GovernancePolicy } from './models/enterprise.js';
import { Membership, RefreshToken, User } from './models/identity.js';
import { mintScimToken } from './routes/scim.js';
import { resolveSafePath, resolveSafePathReal } from './services/repoTools.js';
import { registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('P0 Remediation — Symlink Containment & SCIM Multi-Org Isolation', () => {
  const app = createApp();
  let tmpRoot;
  let wsDir;
  let outsideSecret;

  beforeAll(async () => {
    await connectIsolatedTestDb('p0_remediation');
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'opspilot-p0-'));
    wsDir = path.join(tmpRoot, 'workspace');
    outsideSecret = path.join(tmpRoot, 'outside-secret.txt');
    await fs.mkdir(wsDir, { recursive: true });
    await fs.writeFile(outsideSecret, 'TOP_SECRET', 'utf8');
    await fs.writeFile(path.join(wsDir, 'ok.txt'), 'safe', 'utf8');
  });

  afterAll(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    await disconnectIsolatedTestDb();
  });

  it('blocks percent-encoded traversal, null bytes, absolute paths, and symlink escapes', async () => {
    expect(() => resolveSafePath(wsDir, '../outside-secret.txt')).toThrow(/traversal/i);
    expect(() => resolveSafePath(wsDir, '%2e%2e/outside-secret.txt')).toThrow(/traversal/i);
    expect(() => resolveSafePath(wsDir, 'ok.txt\0.png')).toThrow(/null/i);
    expect(() => resolveSafePath(wsDir, outsideSecret)).toThrow(/absolute/i);
    expect(() => resolveSafePath(wsDir, '.env.production')).toThrow(/sensitive/i);

    const okPath = await resolveSafePathReal(wsDir, 'ok.txt');
    expect(okPath).toContain('ok.txt');

    // Attempt symlink pointing outside workspace (skip gracefully if Windows lacks symlink privilege)
    const linkPath = path.join(wsDir, 'escape-link.txt');
    let linkCreated = false;
    try {
      await fs.symlink(outsideSecret, linkPath, 'file');
      linkCreated = true;
    } catch {
      linkCreated = false;
    }
    if (linkCreated) {
      await expect(resolveSafePathReal(wsDir, 'escape-link.txt')).rejects.toThrow(/symlink escape/i);
    }
  });

  it('SCIM deprovisioning in Org A preserves User.isActive and active membership in Org B', async () => {
    const orgA = await registerOrg(app, 'multi-a');
    const orgB = await registerOrg(app, 'multi-b');

    await GovernancePolicy.findOneAndUpdate(
      { orgId: orgA.orgId },
      { $set: { scimEnabled: true } },
      { upsert: true }
    );
    const { rawToken } = await mintScimToken(orgA.orgId, 'scim-org-a', orgA.userId);

    // Provision shared user in Org A
    const created = await request(app)
      .post('/api/v1/scim/v2/Users')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ userName: 'shared.user@example.com', displayName: 'Shared User', active: true });
    expect(created.status).toBe(201);
    const sharedUserId = created.body.id;

    // Also add active membership + refresh token in Org B
    await Membership.create({ orgId: orgB.orgId, userId: sharedUserId, role: 'developer', status: 'active' });
    await RefreshToken.create({
      userId: sharedUserId,
      orgId: orgA.orgId,
      tokenHash: `tok_org_a_${Date.now()}`,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    });
    await RefreshToken.create({
      userId: sharedUserId,
      orgId: orgB.orgId,
      tokenHash: `tok_org_b_${Date.now()}`,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    });

    // Deprovision in Org A via DELETE
    const del = await request(app)
      .delete(`/api/v1/scim/v2/Users/${sharedUserId}`)
      .set('Authorization', `Bearer ${rawToken}`);
    expect(del.status).toBe(204);

    // Global User.isActive remains true; Org B membership stays active; Org B token stays valid
    const userDoc = await User.findById(sharedUserId).lean();
    expect(userDoc.isActive).toBe(true);
    const memA = await Membership.findOne({ orgId: orgA.orgId, userId: sharedUserId }).lean();
    const memB = await Membership.findOne({ orgId: orgB.orgId, userId: sharedUserId }).lean();
    expect(memA.status).toBe('suspended');
    expect(memB.status).toBe('active');
    expect(await RefreshToken.countDocuments({ userId: sharedUserId, orgId: orgA.orgId, revokedAt: null })).toBe(0);
    expect(await RefreshToken.countDocuments({ userId: sharedUserId, orgId: orgB.orgId, revokedAt: null })).toBe(1);
  });
});
