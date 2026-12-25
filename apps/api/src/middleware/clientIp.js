import { isIP } from 'node:net';
import * as expressRateLimit from 'express-rate-limit';

/**
 * Safely normalizes an IP address string (handling IPv4:port as sent by Smee,
 * bracketed [IPv6]:port, IPv4-mapped IPv6, and plain IPv4/IPv6).
 *
 * Returns a valid IP string, or null if the input is malformed.
 * Does NOT read arbitrary forwarded headers — callers must pass Express's
 * trust-proxy-validated `req.ip` (and optionally `req.socket.remoteAddress`).
 */
export function normalizeIp(raw) {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;

  // Handle IPv4-mapped IPv6 with optional trailing port: ::ffff:140.82.115.12[:16352]
  if (value.toLowerCase().startsWith('::ffff:')) {
    const mapped = value.slice(7);
    if (isIP(mapped) === 4) {
      return mapped;
    }
    const stripped = stripIpv4Port(mapped);
    if (stripped && isIP(stripped) === 4) {
      return stripped;
    }
  }

  // Handle bracketed IPv6 with optional port: [2001:db8::1]:443
  if (value.startsWith('[')) {
    const closeIdx = value.indexOf(']');
    if (closeIdx === -1) return null;
    const host = value.slice(1, closeIdx);
    const rest = value.slice(closeIdx + 1);
    if (rest) {
      if (!rest.startsWith(':')) return null;
      const portNum = Number(rest.slice(1));
      if (!Number.isInteger(portNum) || portNum < 0 || portNum > 65535) return null;
    }
    return isIP(host) === 6 ? host.toLowerCase() : null;
  }

  // Direct valid IPv4 or IPv6
  const directVersion = isIP(value);
  if (directVersion === 4) return value;
  if (directVersion === 6) return value.toLowerCase();

  // Handle IPv4 with port: e.g. 140.82.115.12:16352
  const ipv4NoPort = stripIpv4Port(value);
  if (ipv4NoPort && isIP(ipv4NoPort) === 4) {
    return ipv4NoPort;
  }

  return null;
}

function stripIpv4Port(candidate) {
  const parts = candidate.split(':');
  if (parts.length !== 2) return null;
  const [host, port] = parts;
  if (!/^\d+$/.test(port)) return null;
  const portNum = Number(port);
  if (portNum < 0 || portNum > 65535) return null;
  return host;
}

/**
 * Rate-limit key generator that uses `ipKeyGenerator` when provided by
 * express-rate-limit v8+, and falls back safely to validated normalized IP on v7.
 */
export function safeRateLimitKeyGenerator(req) {
  const normalized =
    normalizeIp(req.ip) || normalizeIp(req.socket?.remoteAddress) || 'unknown';

  if (typeof expressRateLimit.ipKeyGenerator === 'function' && normalized !== 'unknown') {
    return expressRateLimit.ipKeyGenerator(normalized);
  }
  return normalized;
}
