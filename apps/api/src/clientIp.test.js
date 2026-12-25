import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { normalizeIp, safeRateLimitKeyGenerator } from './middleware/clientIp.js';

describe('Client IP normalization & rate-limit safety', () => {
  it('handles normal IPv4 addresses', () => {
    expect(normalizeIp('140.82.115.12')).toBe('140.82.115.12');
    expect(normalizeIp(' 127.0.0.1 ')).toBe('127.0.0.1');
  });

  it('strips valid ports from IPv4:port addresses (Smee forwarded format)', () => {
    expect(normalizeIp('140.82.115.12:16352')).toBe('140.82.115.12');
    expect(normalizeIp('192.168.1.10:443')).toBe('192.168.1.10');
    expect(normalizeIp('::ffff:140.82.115.12:16352')).toBe('140.82.115.12');
    expect(normalizeIp('::ffff:140.82.115.12')).toBe('140.82.115.12');
  });

  it('handles IPv6 and bracketed [IPv6]:port addresses', () => {
    expect(normalizeIp('2001:db8::1')).toBe('2001:db8::1');
    expect(normalizeIp('[2001:DB8::1]:443')).toBe('2001:db8::1');
    expect(normalizeIp('::1')).toBe('::1');
  });

  it('rejects malformed addresses and falls back safely', () => {
    expect(normalizeIp('')).toBeNull();
    expect(normalizeIp('not-an-ip')).toBeNull();
    expect(normalizeIp('999.999.999.999')).toBeNull();
    expect(normalizeIp('140.82.115.12:99999')).toBeNull();
    expect(normalizeIp('140.82.115.12:abc')).toBeNull();
    expect(normalizeIp('[2001:db8::1')).toBeNull();
    expect(normalizeIp(null)).toBeNull();

    expect(
      safeRateLimitKeyGenerator({
        ip: '140.82.115.12:16352',
        socket: { remoteAddress: '127.0.0.1' },
      })
    ).toBe('140.82.115.12');

    expect(
      safeRateLimitKeyGenerator({
        ip: 'not-an-ip',
        socket: { remoteAddress: '127.0.0.1' },
      })
    ).toBe('127.0.0.1');

    expect(
      safeRateLimitKeyGenerator({
        ip: 'invalid',
        socket: { remoteAddress: 'also-invalid' },
      })
    ).toBe('unknown');
  });

  it('serves requests with X-Forwarded-For IPv4:port without ERR_ERL_INVALID_IP_ADDRESS', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/health')
      .set('X-Forwarded-For', '140.82.115.12:16352');
    expect(res.status).toBe(200);
    expect(res.headers['ratelimit-limit']).toBeDefined();
  });
});
