import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Router } from 'express';
import { GovernancePolicy } from '../models/enterprise.js';
import { Organization } from '../models/identity.js';
import { SsoAuthState } from '../models/scim.js';
import { writeAuditLog } from '../services/audit.js';
import { AppError, Errors } from '../utils/errors.js';

export const ssoRouter = Router();

export function createPkcePair() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

/**
 * Verifies an OIDC ID token against explicit issuer, audience, nonce, and signing key.
 * Rejects unsigned/forged tokens, expired tokens, wrong issuer/audience, and nonce mismatch.
 */
export function verifyOidcIdToken({ idToken, expectedIssuer, expectedAudience, expectedNonce, publicKeyPem }) {
  if (!idToken || typeof idToken !== 'string') {
    throw Errors.unauthorized('Missing OIDC ID token');
  }
  if (!publicKeyPem) {
    throw new AppError(503, 'SSO_KEY_NOT_CONFIGURED', 'Tenant OIDC verification key is not configured');
  }
  let claims;
  try {
    claims = jwt.verify(idToken, publicKeyPem, {
      algorithms: ['RS256', 'ES256'],
      issuer: expectedIssuer,
      audience: expectedAudience,
    });
  } catch (err) {
    throw Errors.unauthorized(`OIDC ID token verification failed: ${err.message}`);
  }
  if (!claims || typeof claims !== 'object' || claims.nonce !== expectedNonce) {
    throw Errors.unauthorized('OIDC nonce mismatch');
  }
  // Prevent account takeover via unsafe unverified email linking
  if (claims.email && claims.email_verified === false) {
    throw Errors.forbidden('OIDC email claim must be verified by the identity provider');
  }
  return claims;
}

ssoRouter.get('/:orgSlug/login', async (req, res, next) => {
  try {
    const org = await Organization.findOne({ slug: String(req.params.orgSlug).toLowerCase() }).lean();
    if (!org) throw Errors.notFound('Organization');
    const policy = await GovernancePolicy.findOne({ orgId: org._id }).lean();
    if (!policy?.ssoEnabled || policy.ssoProvider !== 'oidc' || !policy.ssoIssuerUrl) {
      throw new AppError(400, 'SSO_NOT_ENABLED', 'OIDC SSO is not enabled for this organization');
    }

    const state = crypto.randomBytes(24).toString('base64url');
    const nonce = crypto.randomBytes(24).toString('base64url');
    const { verifier, challenge } = createPkcePair();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await SsoAuthState.create({
      orgId: org._id,
      state,
      nonce,
      codeVerifier: verifier,
      expiresAt,
    });

    await writeAuditLog({
      orgId: org._id,
      actorType: 'system',
      actorId: 'sso',
      action: 'sso.login.initiated',
      resourceType: 'organization',
      resourceId: String(org._id),
      traceId: req.requestId,
      metadata: { provider: 'oidc' },
      ip: req.ip,
    });

    const authUrl = new URL('/authorize', policy.ssoIssuerUrl);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid profile email');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('nonce', nonce);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');

    res.json({
      data: {
        authorizationUrl: authUrl.toString(),
        state,
        expiresAt: expiresAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

ssoRouter.post('/callback/verify', async (req, res, next) => {
  try {
    const { state } = req.body ?? {};
    if (typeof state !== 'string' || state.length < 16) {
      throw Errors.badRequest('Invalid SSO state');
    }
    const stateDoc = await SsoAuthState.findOneAndUpdate(
      { state, usedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();
    if (!stateDoc) {
      throw Errors.unauthorized('SSO state is invalid, expired, or already used');
    }
    // Live IdP code exchange requires tenant-configured OIDC client credentials & JWKS endpoint.
    throw new AppError(
      503,
      'SSO_IDP_CREDENTIALS_REQUIRED',
      'Tenant OIDC client credentials and JWKS endpoint must be configured to complete token exchange'
    );
  } catch (err) {
    next(err);
  }
});
