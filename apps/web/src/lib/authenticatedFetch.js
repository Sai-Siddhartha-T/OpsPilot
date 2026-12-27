export function createAuthenticatedFetcher({ getAuthState, setAccessToken, clearSession, fetchImpl }) {
  let refreshPromise = null;

  async function refreshAccessToken() {
    if (!refreshPromise) {
      refreshPromise = (async () => {
        try {
          const res = await fetchImpl('/api/v1/auth/refresh', {
            method: 'POST',
            credentials: 'include',
          });
          if (!res.ok) return null;
          const data = await res.json();
          if (typeof data.accessToken !== 'string' || !data.accessToken) return null;
          setAccessToken(data.accessToken);
          return data.accessToken;
        } catch {
          return null;
        } finally {
          refreshPromise = null;
        }
      })();
    }
    return refreshPromise;
  }

  async function authenticatedFetch(path, options = {}, retry = true) {
    const { accessToken, orgId } = getAuthState();
    const headers = new Headers(options.headers);
    if (!headers.has('Content-Type') && options.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    if (orgId) headers.set('x-org-id', orgId);

    const res = await fetchImpl(path, {
      ...options,
      headers,
      credentials: 'include',
    });
    const isAuthEndpoint = path.includes('/auth/login') || path.includes('/auth/register') || path.includes('/auth/refresh');
    if (res.status === 401 && retry && !isAuthEndpoint && !options.signal?.aborted) {
      const newToken = await refreshAccessToken();
      if (newToken) return authenticatedFetch(path, options, false);
      clearSession();
    }
    return res;
  }

  return { authenticatedFetch, refreshAccessToken };
}
