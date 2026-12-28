import crypto from 'node:crypto';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { GovernancePolicy } from './models/enterprise.js';
import { clearOidcCaches } from './services/oidcClient.js';
import { createMemberToken, registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('P0 — OIDC Authorization-Code Exchange & Callback', () => {
  const app = createApp();
  let idpServer;
  let idpUrl;
  let privateKeyPem;
  let publicJwk;
  let lastTokenBody = '';
  let nextIdTokenClaims = null;
  let owner;
  let member;
  let orgSlug;

  beforeAll(async () => {
    await connectIsolatedTestDb('oidc_callback');
    clearOidcCaches();

    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    publicJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'opspilot-test-kid-1', use: 'sig', alg: 'RS256' };

    idpServer = http.createServer((req, res) => {
      if (req.url === '/.well-known/openid-configuration') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          issuer: idpUrl,
          authorization_endpoint: `${idpUrl}/authorize`,
          token_endpoint: `${idpUrl}/token`,
          jwks_uri: `${idpUrl}/jwks`,
        }));
        return;
      }
      if (req.url === '/jwks') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ keys: [publicJwk] }));
        return;
      }
      if (req.url === '/token' && req.method === 'POST') {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          lastTokenBody = Buffer.concat(chunks).toString('utf8');
          const idToken = jwt.sign(nextIdTokenClaims, privateKeyPem, {
            algorithm: 'RS256',
            keyid: 'opspilot-test-kid-1',
            issuer: idpUrl,
            audience: 'opspilot-oidc-client',
            expiresIn: '5m',
          });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id_token: idToken, access_token: 'idp-access-unused', token_type: 'Bearer' }));
        });
        return;
      }
      res.writeHead(404).end();
    });

    await new Promise((resolve) => idpServer.listen(0, '127.0.0.1', resolve));
    const addr = idpServer.address();
    idpUrl = `http://127.0.0.1:${addr.port}`;

    process.env.OIDC_CLIENT_ID = 'opspilot-oidc-client';
    process.env.OIDC_CLIENT_SECRET = 'opspilot-oidc-secret';
    process.env.OIDC_CALLBACK_URL = 'http://localhost:5173/api/v1/auth/sso/callback';

    const tag = uniqueTag('oidc');
    owner = await registerOrg(app, tag);
    orgSlug = owner.orgSlug || owner.res.body.organization.slug;
    member = await createMemberToken(app, owner.orgId, 'developer', `${tag}-dev`);

    await GovernancePolicy.create({
      orgId: owner.orgId,
      ssoEnabled: true,
      ssoProvider: 'oidc',
      ssoIssuerUrl: idpUrl,
    });
  });

  afterAll(async () => {
    delete process.env.OIDC_CLIENT_ID;
    delete process.env.OIDC_CLIENT_SECRET;
    delete process.env.OIDC_CALLBACK_URL;
    clearOidcCaches();
    await new Promise((resolve) => idpServer.close(resolve));
    await disconnectIsolatedTestDb();
  });

  it('completes real auth-code exchange with PKCE, RS256 JWKS verification, JWT + cookie issuance, and blocks state replay', async () => {
    const loginRes = await request(app).get(`/api/v1/auth/sso/${orgSlug}/login`);
    expect(loginRes.status).toBe(200);
    const { authorizationUrl, state } = loginRes.body.data;
    const authParsed = new URL(authorizationUrl);
    const nonce = authParsed.searchParams.get('nonce');
    expect(authParsed.searchParams.get('code_challenge_method')).toBe('S256');

    nextIdTokenClaims = {
      sub: 'idp-user-1',
      email: member.email,
      email_verified: true,
      nonce,
    };

    const cbRes = await request(app)
      .get('/api/v1/auth/sso/callback')
      .query({ code: 'auth-code-123', state });
    expect(cbRes.status).toBe(200);
    expect(cbRes.body.data.accessToken).toBeTruthy();
    expect(cbRes.body.data.user.email).toBe(member.email);
    expect(cbRes.body.data.role).toBe('developer');
    expect(cbRes.headers['set-cookie']?.some((c) => c.startsWith('opspilot_refresh='))).toBe(true);
    expect(lastTokenBody).toContain('code_verifier=');
    expect(lastTokenBody).toContain('grant_type=authorization_code');

    // Replay of the same state MUST be rejected (401)
    const replayRes = await request(app)
      .post('/api/v1/auth/sso/callback/verify')
      .send({ code: 'auth-code-123', state });
    expect(replayRes.status).toBe(401);
  });

  it('rejects nonce mismatch (401) and unverified email claim (403)', async () => {
    const l1 = await request(app).get(`/api/v1/auth/sso/${orgSlug}/login`);
    nextIdTokenClaims = { sub: 'idp-user-2', email: member.email, email_verified: true, nonce: 'wrong-nonce' };
    const r1 = await request(app).post('/api/v1/auth/sso/callback/verify').send({ code: 'c1', state: l1.body.data.state });
    expect(r1.status).toBe(401);

    const l2 = await request(app).get(`/api/v1/auth/sso/${orgSlug}/login`);
    const n2 = new URL(l2.body.data.authorizationUrl).searchParams.get('nonce');
    nextIdTokenClaims = { sub: 'idp-user-3', email: member.email, email_verified: false, nonce: n2 };
    const r2 = await request(app).post('/api/v1/auth/sso/callback/verify').send({ code: 'c2', state: l2.body.data.state });
    expect(r2.status).toBe(403);
  });
});
