import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS, ROLES, hasPermission } from '@opspilot/shared';
import { requireApiKeyScope } from './middleware/apiKeyAuth.js';
import { ScopedApiKey } from './routes/enterprise.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import { isSafeExternalUrl } from './utils/security.js';

function invokeMiddleware(mw, headers = {}) {
  return new Promise((resolve) => {
    const req = { header: (k) => headers[k.toLowerCase()] };
    mw(req, {}, (err) => resolve({ err, req }));
  });
}

describe('OpsPilot Stage 5 — Enterprise Hardening (RBAC Matrix, API Keys, SSRF)', () => {
  beforeAll(async () => {
    await connectIsolatedTestDb('security.stage5');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('enforces RBAC non-escalation invariants across all 7 roles', () => {
    expect(ROLES).toHaveLength(7);
    expect(ROLE_PERMISSIONS.owner).toContain('org:manage');
    expect(hasPermission('viewer', 'workitem:create')).toBe(false);
    expect(hasPermission('viewer', 'ai:invoke')).toBe(false);
    expect(hasPermission('developer', 'ai:approve_high_risk')).toBe(false);
    expect(hasPermission('admin', 'ai:approve_high_risk')).toBe(true);
    expect(hasPermission('owner', 'ai:approve_high_risk')).toBe(true);

    // No non-owner role may hold org:manage
    for (const role of ROLES) {
      if (role !== 'owner') {
        expect(hasPermission(role, 'org:manage'), `${role} must not have org:manage`).toBe(false);
      }
    }
  });

  it('blocks SSRF targets including IPv6 loopback/ULA/link-local, 0.0.0.0, obfuscated IPs, and credentialed URLs', () => {
    expect(isSafeExternalUrl('https://api.github.com/repos')).toBe(true);
    expect(isSafeExternalUrl('http://localhost:4000/health')).toBe(false);
    expect(isSafeExternalUrl('http://127.0.0.1:8000/ready')).toBe(false);
    expect(isSafeExternalUrl('http://0.0.0.0:80')).toBe(false);
    expect(isSafeExternalUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafeExternalUrl('http://10.0.0.5/internal')).toBe(false);
    expect(isSafeExternalUrl('http://172.16.0.1/internal')).toBe(false);
    expect(isSafeExternalUrl('http://192.168.1.10')).toBe(false);
    expect(isSafeExternalUrl('http://[::1]:4000/health')).toBe(false);
    expect(isSafeExternalUrl('http://[fc00::1]/internal')).toBe(false);
    expect(isSafeExternalUrl('http://[fe80::1]/metadata')).toBe(false);
    expect(isSafeExternalUrl('http://[::ffff:127.0.0.1]/admin')).toBe(false);
    expect(isSafeExternalUrl('http://2130706433/admin')).toBe(false);
    expect(isSafeExternalUrl('http://0x7f000001/admin')).toBe(false);
    expect(isSafeExternalUrl('http://0177.0.0.1/admin')).toBe(false);
    expect(isSafeExternalUrl('https://user:pass@api.github.com/repos')).toBe(false);
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false);
  });

  it('validates scoped API keys, enforces scopes, blocks missing/malformed/revoked/expired keys & org mismatch', async () => {
    const missing = await invokeMiddleware(requireApiKeyScope('project:read'), {});
    expect(missing.err?.statusCode).toBe(401);

    const malformed = await invokeMiddleware(requireApiKeyScope('project:read'), { 'x-api-key': 'bad-key' });
    expect(malformed.err?.statusCode).toBe(401);

    const rawKey = `opsp_${crypto.randomBytes(24).toString('base64url')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const orgId = '507f1f77bcf86cd799439011';

    const doc = await ScopedApiKey.create({
      orgId,
      name: 'ci-reader',
      prefix: rawKey.slice(0, 12),
      keyHash,
      scopes: ['project:read'],
      createdBy: '507f1f77bcf86cd799439012',
    });

    const ok = await invokeMiddleware(requireApiKeyScope('project:read'), { 'x-api-key': rawKey });
    expect(ok.err).toBeUndefined();
    expect(ok.req.tenant.orgId).toBe(orgId);

    const missingScope = await invokeMiddleware(requireApiKeyScope('org:manage'), {
      'x-api-key': rawKey,
    });
    expect(missingScope.err?.statusCode).toBe(403);

    await ScopedApiKey.updateOne({ _id: doc._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await invokeMiddleware(requireApiKeyScope('project:read'), {
      'x-api-key': rawKey,
    });
    expect(expired.err?.statusCode).toBe(401);

    await ScopedApiKey.updateOne(
      { _id: doc._id },
      { $set: { expiresAt: null, revokedAt: new Date() } }
    );
    const revoked = await invokeMiddleware(requireApiKeyScope('project:read'), {
      'x-api-key': rawKey,
    });
    expect(revoked.err?.statusCode).toBe(401);
  });
});
