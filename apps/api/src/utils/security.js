/**
 * Hardened SSRF guard blocking loopback, unspecified, metadata, private RFC1918,
 * IPv6 ULA/link-local/mapped-loopback, obfuscated integer/octal/hex IPv4,
 * and credentialed URLs for outbound user-supplied URLs.
 */

function isPrivateIpv4Octets(a, b) {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function parseObfuscatedIpv4(host) {
  // Single integer (decimal or 0x hex), e.g., 2130706433 or 0x7f000001
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) {
    const num = Number(host);
    if (!Number.isFinite(num) || num < 0 || num > 0xffffffff) return null;
    return [
      (num >>> 24) & 0xff,
      (num >>> 16) & 0xff,
      (num >>> 8) & 0xff,
      num & 0xff,
    ];
  }
  // Dotted octal/hex/decimal IPv4 (2-4 parts)
  if (/^(?:0x[0-9a-f]+|0[0-7]*|\d+)(?:\.(?:0x[0-9a-f]+|0[0-7]*|\d+)){1,3}$/i.test(host)) {
    const parts = host.split('.');
    const octets = parts.map((p) => {
      if (/^0x/i.test(p)) return parseInt(p, 16);
      if (/^0[0-7]+$/.test(p)) return parseInt(p, 8);
      return parseInt(p, 10);
    });
    if (octets.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return null;
    if (octets.length === 4) return octets;
  }
  return null;
}

/** Escapes user input for safe literal MongoDB $regex matching (prevents ReDoS & injection). */
export function escapeRegex(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!['https:', 'http:'].includes(parsed.protocol)) return false;
    // Block credentialed URLs (http://user:pass@host)
    if (parsed.username || parsed.password) return false;

    const rawHost = parsed.hostname.toLowerCase();
    const host = rawHost.replace(/^\[|\]$/g, '');

    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host === '0.0.0.0' ||
      host === '::' ||
      host === '::1' ||
      host === '0:0:0:0:0:0:0:1' ||
      host === '0:0:0:0:0:0:0:0'
    ) {
      return false;
    }

    // IPv6 ULA (fc00::/7), link-local (fe80::/10), and IPv4-mapped (::ffff:...)
    if (host.includes(':')) {
      if (
        /^f[cd][0-9a-f]{2}:/i.test(host) ||
        /^fe[89ab][0-9a-f]:/i.test(host) ||
        host.startsWith('::ffff:')
      ) {
        return false;
      }
      return true;
    }

    // Decimal, hex, octal, or standard dotted IPv4
    const octets = parseObfuscatedIpv4(host);
    if (octets && isPrivateIpv4Octets(octets[0], octets[1])) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}
