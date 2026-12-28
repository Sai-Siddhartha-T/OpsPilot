import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Router } from 'express';
import { env } from '../config/env.js';
import { GovernancePolicy } from '../models/enterprise.js';
import { Membership, Organization, RefreshToken, User } from '../models/identity.js';
import { SsoAuthState } from '../models/scim.js';
import { writeAuditLog } from '../services/audit.js';
import {
  exchangeAuthorizationCode,
  fetchJwksKeyPem,
  fetchOidcDiscovery,
} from '../services/oidcClient.js';
import { AppError, Errors } from '../utils/errors.js';
import { generateRefreshToken, hashToken, signAccessToken } from '../utils/jwt.js';

export const ssoRouter = Router();
const REFRESH_COOKIE = 'opspilot_refresh';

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
  if (claims.email && claims.email_verified === false) {
    throw Errors.forbidden('OIDC email claim must be verified by the identity provider');
  }
  return claims;
}

async function completeOidcCallback({ code, state, req, res }) {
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

  const org = await Organization.findById(stateDoc.orgId).lean();
  const policy = await GovernancePolicy.findOne({ orgId: stateDoc.orgId }).lean();
  if (!org || !policy?.ssoEnabled || policy.ssoProvider !== 'oidc' || !policy.ssoIssuerUrl) {
    throw new AppError(400, 'SSO_NOT_ENABLED', 'OIDC SSO is not enabled for this organization');
  }

  const clientId = process.env.OIDC_CLIENT_ID || env.OIDC_CLIENT_ID;
  const clientSecret = process.env.OIDC_CLIENT_SECRET || env.OIDC_CLIENT_SECRET;
  const redirectUri =
    process.env.OIDC_CALLBACK_URL ||
    env.OIDC_CALLBACK_URL ||
    `${env.WEB_URL.replace(/\/+$/, '')}/api/v1/auth/sso/callback`;

  if (!clientId) {
    throw new AppError(
      503,
      'SSO_IDP_CREDENTIALS_REQUIRED',
      'Tenant OIDC client credentials and JWKS endpoint must be configured to complete token exchange'
    );
  }
  if (typeof code !== 'string' || code.trim().length === 0) {
    throw Errors.badRequest('Missing OIDC authorization code');
  }

  const allowLoopback = env.NODE_ENV !== 'production';
  const timeoutMs = env.OIDC_JWKS_TIMEOUT_MS || 5000;
  const discovery = await fetchOidcDiscovery(policy.ssoIssuerUrl, { timeoutMs, allowLoopback });
  const tokens = await exchangeAuthorizationCode({
    tokenEndpoint: discovery.token_endpoint,
    code: code.trim(),
    codeVerifier: stateDoc.codeVerifier,
    redirectUri,
    clientId,
    clientSecret,
    timeoutMs,
    allowLoopback,
  });

  const decodedHeader = jwt.decode(tokens.id_token, { complete: true });
  const kid = decodedHeader?.header?.kid || null;
  const publicKeyPem = await fetchJwksKeyPem(discovery.jwks_uri, kid, { timeoutMs, allowLoopback });

  const claims = verifyOidcIdToken({
    idToken: tokens.id_token,
    expectedIssuer: discovery.issuer,
    expectedAudience: clientId,
    expectedNonce: stateDoc.nonce,
    publicKeyPem,
  });

  const email = String(claims.email || '').trim().toLowerCase();
  if (!email) {
    throw Errors.unauthorized('OIDC ID token did not contain an email claim');
  }

  const user = await User.findOne({ email });
  if (!user || user.isActive === false) {
    await writeAuditLog({
      orgId: org._id,
      actorType: 'system',
      actorId: 'sso',
      action: 'sso.login.denied',
      resourceType: 'organization',
      resourceId: String(org._id),
      traceId: req.requestId,
      metadata: { reason: user ? 'user_inactive' : 'user_not_provisioned', provider: 'oidc' },
      ip: req.ip,
    });
    throw Errors.forbidden('User is not provisioned or is inactive in OpsPilot');
  }

  const membership = await Membership.findOne({
    orgId: org._id,
    userId: user._id,
    status: 'active',
  }).lean();
  if (!membership) {
    throw Errors.forbidden('User does not hold an active membership in this organization');
  }

  const accessToken = signAccessToken({
    sub: user._id.toString(),
    email: user.email,
    name: user.name,
    orgId: org._id.toString(),
  });
  const rawRefresh = generateRefreshToken();
  await RefreshToken.create({
    userId: user._id,
    orgId: org._id,
    familyId: crypto.randomUUID(),
    tokenHash: hashToken(rawRefresh),
    expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
    revokedAt: null,
    userAgent: req.header('user-agent'),
    ip: req.ip,
  });

  res.cookie(REFRESH_COOKIE, rawRefresh, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
  });

  user.lastLoginAt = new Date();
  await user.save();

  await writeAuditLog({
    orgId: org._id,
    actorType: 'user',
    actorId: user._id.toString(),
    action: 'sso.login.succeeded',
    resourceType: 'organization',
    resourceId: String(org._id),
    traceId: req.requestId,
    metadata: { provider: 'oidc', role: membership.role },
    ip: req.ip,
  });

  return {
    accessToken,
    user: { id: user._id, email: user.email, name: user.name },
    organization: { id: org._id, name: org.name, slug: org.slug },
    role: membership.role,
  };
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
    if (process.env.OIDC_CLIENT_ID || env.OIDC_CLIENT_ID) {
      authUrl.searchParams.set('client_id', process.env.OIDC_CLIENT_ID || env.OIDC_CLIENT_ID);
    }
    if (process.env.OIDC_CALLBACK_URL || env.OIDC_CALLBACK_URL) {
      authUrl.searchParams.set('redirect_uri', process.env.OIDC_CALLBACK_URL || env.OIDC_CALLBACK_URL);
    }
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

ssoRouter.get('/callback', async (req, res, next) => {
  try {
    const result = await completeOidcCallback({
      code: req.query.code,
      state: req.query.state,
      req,
      res,
    });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

ssoRouter.post('/callback/verify', async (req, res, next) => {
  try {
    const result = await completeOidcCallback({
      code: req.body?.code,
      state: req.body?.state,
      req,
      res,
    });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});
