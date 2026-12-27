import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { GovernancePolicy } from './models/enterprise.js';
import { AuditLog, RefreshToken } from './models/identity.js';
import { mintScimToken } from './routes/scim.js';
import { verifyOidcIdToken } from './routes/sso.js';
import { registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('Milestone 4 — Enterprise SSO (OIDC) & SCIM 2.0 Provisioning', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectIsolatedTestDb('m4_enterprise_identity');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('SCIM 2.0: provisions user, enforces tenant isolation, blocks owner escalation, and deprovisions with session revocation', async () => {
    const orgA = await registerOrg(app, 'scim-a');
    const orgB = await registerOrg(app, 'scim-b');

    await GovernancePolicy.findOneAndUpdate(
      { orgId: orgA.orgId },
      { $set: { scimEnabled: true } },
      { upsert: true }
    );
    const { rawToken } = await mintScimToken(orgA.orgId, 'okta-scim', orgA.userId);

    // Reject missing/invalid token
    const unauth = await request(app).get('/api/v1/scim/v2/Users');
    expect(unauth.status).toBe(401);

    // Provision a new user
    const created = await request(app)
      .post('/api/v1/scim/v2/Users')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ userName: 'alice.scim@example.com', displayName: 'Alice SCIM', active: true });
    expect(created.status).toBe(201);
    const aliceId = created.body.id;

    // Filter by userName
    const filtered = await request(app)
      .get('/api/v1/scim/v2/Users')
      .query({ filter: 'userName eq "alice.scim@example.com"' })
      .set('Authorization', `Bearer ${rawToken}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.totalResults).toBe(1);

    // Cross-tenant SCIM token cannot access orgA user
    await GovernancePolicy.findOneAndUpdate(
      { orgId: orgB.orgId },
      { $set: { scimEnabled: true } },
      { upsert: true }
    );
    const { rawToken: tokenB } = await mintScimToken(orgB.orgId, 'okta-b', orgB.userId);
    const cross = await request(app)
      .get(`/api/v1/scim/v2/Users/${aliceId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(cross.status).toBe(404);

    // Block privileged 'owner' role mapping via SCIM Group
    const escalate = await request(app)
      .post('/api/v1/scim/v2/Groups')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ displayName: 'Admins', mappedRole: 'owner' });
    expect(escalate.status).toBe(403);

    // Safe group mapping works
    const grp = await request(app)
      .post('/api/v1/scim/v2/Groups')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ displayName: 'Engineers', mappedRole: 'developer', members: [{ value: aliceId }] });
    expect(grp.status).toBe(201);

    // Seed active refresh token for Alice and verify PATCH active:false revokes it
    await RefreshToken.create({
      userId: aliceId,
      orgId: orgA.orgId,
      tokenHash: `scim_rev_${Date.now()}`,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    });
    const deprov = await request(app)
      .patch(`/api/v1/scim/v2/Users/${aliceId}`)
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ Operations: [{ op: 'replace', path: 'active', value: false }] });
    expect(deprov.status).toBe(200);
    expect(deprov.body.active).toBe(false);

    const activeTokens = await RefreshToken.countDocuments({ userId: aliceId, revokedAt: null });
    expect(activeTokens).toBe(0);

    const audit = await AuditLog.findOne({
      orgId: orgA.orgId,
      action: 'scim.user.deprovisioned',
      resourceId: aliceId,
    }).lean();
    expect(audit).toBeTruthy();

    // Reactivate via PATCH active:true
    const reactivated = await request(app)
      .patch(`/api/v1/scim/v2/Users/${aliceId}`)
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ Operations: [{ op: 'replace', path: 'active', value: true }] });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.active).toBe(true);

    // Group PATCH (remove member) & DELETE
    const groupId = grp.body.id;
    const patchedGrp = await request(app)
      .patch(`/api/v1/scim/v2/Groups/${groupId}`)
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ Operations: [{ op: 'remove', path: `members[value eq "${aliceId}"]` }] });
    expect(patchedGrp.status).toBe(200);
    expect(patchedGrp.body.members.length).toBe(0);

    const delGrp = await request(app)
      .delete(`/api/v1/scim/v2/Groups/${groupId}`)
      .set('Authorization', `Bearer ${rawToken}`);
    expect(delGrp.status).toBe(204);

    // Concurrent duplicate user provisioning succeeds idempotently
    const [d1, d2] = await Promise.all([
      request(app)
        .post('/api/v1/scim/v2/Users')
        .set('Authorization', `Bearer ${rawToken}`)
        .send({ userName: 'race.scim@example.com', displayName: 'Race User' }),
      request(app)
        .post('/api/v1/scim/v2/Users')
        .set('Authorization', `Bearer ${rawToken}`)
        .send({ userName: 'race.scim@example.com', displayName: 'Race User' }),
    ]);
    expect([d1.status, d2.status]).toEqual([201, 201]);
    expect(d1.body.id).toBe(d2.body.id);

    // Admin SCIM token mint & revoke HTTP lifecycle
    const minted = await request(app)
      .post('/api/v1/enterprise/governance/scim-tokens')
      .set('Authorization', `Bearer ${orgA.token}`)
      .send({ name: 'entra-sync' });
    expect(minted.status).toBe(201);
    const revoked = await request(app)
      .delete(`/api/v1/enterprise/governance/scim-tokens/${minted.body.data.id}`)
      .set('Authorization', `Bearer ${orgA.token}`);
    expect(revoked.status).toBe(200);
    const afterRevoke = await request(app)
      .get('/api/v1/scim/v2/Users')
      .set('Authorization', `Bearer ${minted.body.data.plaintextToken}`);
    expect(afterRevoke.status).toBe(401);
  });

  it('OIDC SSO: validates RS256 signature, issuer, audience, nonce, blocks unverified email, and rejects single-use state replay', async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' });

    const validToken = jwt.sign(
      { sub: 'u1', email: 'sso@example.com', email_verified: true, nonce: 'n-123' },
      privateKey,
      { algorithm: 'RS256', issuer: 'https://idp.example.com', audience: 'opspilot-api', expiresIn: '5m' }
    );
    const claims = verifyOidcIdToken({
      idToken: validToken,
      expectedIssuer: 'https://idp.example.com',
      expectedAudience: 'opspilot-api',
      expectedNonce: 'n-123',
      publicKeyPem: pubPem,
    });
    expect(claims.email).toBe('sso@example.com');

    // Unverified email claim rejected (account takeover protection)
    const unverifiedToken = jwt.sign(
      { sub: 'u2', email: 'victim@example.com', email_verified: false, nonce: 'n-123' },
      privateKey,
      { algorithm: 'RS256', issuer: 'https://idp.example.com', audience: 'opspilot-api', expiresIn: '5m' }
    );
    expect(() =>
      verifyOidcIdToken({
        idToken: unverifiedToken,
        expectedIssuer: 'https://idp.example.com',
        expectedAudience: 'opspilot-api',
        expectedNonce: 'n-123',
        publicKeyPem: pubPem,
      })
    ).toThrow(/verified/i);

    // Wrong nonce rejected
    expect(() =>
      verifyOidcIdToken({
        idToken: validToken,
        expectedIssuer: 'https://idp.example.com',
        expectedAudience: 'opspilot-api',
        expectedNonce: 'wrong-nonce',
        publicKeyPem: pubPem,
      })
    ).toThrow(/nonce/i);

    // Wrong issuer rejected
    expect(() =>
      verifyOidcIdToken({
        idToken: validToken,
        expectedIssuer: 'https://evil.example.com',
        expectedAudience: 'opspilot-api',
        expectedNonce: 'n-123',
        publicKeyPem: pubPem,
      })
    ).toThrow(/verification failed/i);

    // State replay rejected
    const org = await registerOrg(app, 'sso-org');
    await GovernancePolicy.findOneAndUpdate(
      { orgId: org.orgId },
      { $set: { ssoEnabled: true, ssoProvider: 'oidc', ssoIssuerUrl: 'https://idp.example.com' } },
      { upsert: true }
    );
    const orgSlug = org.res.body.organization.slug;
    const init = await request(app).get(`/api/v1/auth/sso/${orgSlug}/login`);
    expect(init.status).toBe(200);
    expect(init.body.data.authorizationUrl).toContain('code_challenge_method=S256');

    const cb1 = await request(app).post('/api/v1/auth/sso/callback/verify').send({ state: init.body.data.state });
    expect(cb1.status).toBe(503); // Honest: IdP credentials required
    const cb2 = await request(app).post('/api/v1/auth/sso/callback/verify').send({ state: init.body.data.state });
    expect(cb2.status).toBe(401); // State consumed — replay blocked
  });
});
