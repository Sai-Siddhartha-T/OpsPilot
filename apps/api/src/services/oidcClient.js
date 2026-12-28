import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError, Errors } from '../utils/errors.js';

const discoveryCache = new Map();
const jwksCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

function isPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (host === 'localhost' || host === '::1' || host === '127.0.0.1' || host.endsWith('.local')) {
    return true;
  }
  return /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

export function assertSafeOidcUrl(rawUrl, { allowLoopback = false } = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Errors.badRequest('Invalid OIDC URL');
  }
  if (parsed.username || parsed.password) {
    throw Errors.badRequest('OIDC URL must not contain credentials');
  }
  const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname.toLowerCase());
  if (parsed.protocol !== 'https:' && !(allowLoopback && isLoopback && parsed.protocol === 'http:')) {
    throw Errors.badRequest('OIDC endpoints must use HTTPS');
  }
  if (!allowLoopback && isPrivateHost(parsed.hostname)) {
    throw Errors.badRequest('OIDC endpoint must not target private or loopback addresses');
  }
  return parsed;
}

export async function fetchOidcDiscovery(issuerUrl, { timeoutMs = 5000, allowLoopback = false } = {}) {
  const normalized = issuerUrl.replace(/\/+$/, '');
  const cached = discoveryCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) return cached.doc;

  const discoveryUrl = assertSafeOidcUrl(`${normalized}/.well-known/openid-configuration`, { allowLoopback });
  const res = await fetch(discoveryUrl.toString(), {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new AppError(502, 'OIDC_DISCOVERY_FAILED', `OIDC discovery returned HTTP ${res.status}`);
  }
  const doc = await res.json();
  if (!doc?.token_endpoint || !doc?.jwks_uri || !doc?.issuer) {
    throw new AppError(502, 'OIDC_DISCOVERY_INVALID', 'OIDC discovery metadata is incomplete');
  }
  assertSafeOidcUrl(doc.token_endpoint, { allowLoopback });
  assertSafeOidcUrl(doc.jwks_uri, { allowLoopback });
  discoveryCache.set(normalized, { doc, expiresAt: Date.now() + CACHE_TTL_MS });
  return doc;
}

export async function fetchJwksKeyPem(jwksUri, kid, { timeoutMs = 5000, allowLoopback = false } = {}) {
  const cached = jwksCache.get(jwksUri);
  let jwks = cached && cached.expiresAt > Date.now() ? cached.jwks : null;
  if (!jwks) {
    const safeUri = assertSafeOidcUrl(jwksUri, { allowLoopback });
    const res = await fetch(safeUri.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new AppError(502, 'OIDC_JWKS_FAILED', `OIDC JWKS endpoint returned HTTP ${res.status}`);
    }
    jwks = await res.json();
    jwksCache.set(jwksUri, { jwks, expiresAt: Date.now() + CACHE_TTL_MS });
  }
  const keys = Array.isArray(jwks?.keys) ? jwks.keys : [];
  const matched = kid ? keys.find((k) => k.kid === kid) : keys.find((k) => k.use === 'sig' || k.kty === 'RSA' || k.kty === 'EC');
  if (!matched) {
    throw Errors.unauthorized(`OIDC signing key "${kid || 'default'}" not found in JWKS`);
  }
  const pubKeyObj = crypto.createPublicKey({ key: matched, format: 'jwk' });
  return pubKeyObj.export({ type: 'spki', format: 'pem' }).toString();
}

export async function exchangeAuthorizationCode({
  tokenEndpoint,
  code,
  codeVerifier,
  redirectUri,
  clientId,
  clientSecret,
  timeoutMs = 5000,
  allowLoopback = false,
}) {
  const safeEndpoint = assertSafeOidcUrl(tokenEndpoint, { allowLoopback });
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier,
  });
  if (clientSecret) {
    form.set('client_secret', clientSecret);
  }
  const res = await fetch(safeEndpoint.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw Errors.unauthorized(`OIDC token exchange failed (HTTP ${res.status})`);
  }
  const tokens = await res.json();
  if (!tokens?.id_token || typeof tokens.id_token !== 'string') {
    throw Errors.unauthorized('OIDC token response did not include an id_token');
  }
  return tokens;
}

export function clearOidcCaches() {
  discoveryCache.clear();
  jwksCache.clear();
}
