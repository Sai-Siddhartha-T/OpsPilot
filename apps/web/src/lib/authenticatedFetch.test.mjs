import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAuthenticatedFetcher } from './authenticatedFetch.js';

describe('authenticated fetch refresh', () => {
  it('refreshes a stale access token and retries streaming requests with the same tenant scope', async () => {
    let accessToken = 'expired-access';
    const calls = [];
    const fetchImpl = async (path, options) => {
      calls.push({
        path,
        authorization: options.headers?.get('Authorization') ?? null,
        orgId: options.headers?.get('x-org-id') ?? null,
      });
      if (path === '/api/v1/auth/refresh') {
        return new Response(JSON.stringify({ accessToken: 'fresh-access' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (options.headers.get('Authorization') === 'Bearer expired-access') {
        return new Response('expired', { status: 401 });
      }
      return new Response('event: run.completed\ndata: {}\n\n', { status: 200 });
    };
    const auth = createAuthenticatedFetcher({
      getAuthState: () => ({ accessToken, orgId: 'org-test' }),
      setAccessToken: (value) => { accessToken = value; },
      clearSession: () => assert.fail('valid refresh should preserve the session'),
      fetchImpl,
    });

    const response = await auth.authenticatedFetch('/api/v1/ai/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });

    assert.equal(response.status, 200);
    assert.deepEqual(calls.map((call) => call.path), [
      '/api/v1/ai/stream',
      '/api/v1/auth/refresh',
      '/api/v1/ai/stream',
    ]);
    assert.equal(calls[0].authorization, 'Bearer expired-access');
    assert.equal(calls[2].authorization, 'Bearer fresh-access');
    assert.equal(calls[2].orgId, 'org-test');
  });

  it('clears the session when refresh fails and does not retry the protected request', async () => {
    let cleared = 0;
    const paths = [];
    const auth = createAuthenticatedFetcher({
      getAuthState: () => ({ accessToken: 'expired-access', orgId: 'org-test' }),
      setAccessToken: () => assert.fail('failed refresh cannot set a token'),
      clearSession: () => { cleared += 1; },
      fetchImpl: async (path) => {
        paths.push(path);
        return path === '/api/v1/auth/refresh'
          ? new Response('{}', { status: 401 })
          : new Response('expired', { status: 401 });
      },
    });

    const response = await auth.authenticatedFetch('/api/v1/ai/stream');

    assert.equal(response.status, 401);
    assert.deepEqual(paths, ['/api/v1/ai/stream', '/api/v1/auth/refresh']);
    assert.equal(cleared, 1);
  });
});
