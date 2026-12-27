import { useAuthStore } from '@/store/useAuthStore';
export class ApiError extends Error {
    status;
    code;
    details;
    constructor(status, code, message, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }
}
let refreshPromise = null;

async function tryRefreshToken() {
    if (!refreshPromise) {
        refreshPromise = (async () => {
            try {
                const res = await fetch('/api/v1/auth/refresh', {
                    method: 'POST',
                    credentials: 'include',
                });
                if (!res.ok) return null;
                const data = await res.json();
                if (data.accessToken) {
                    useAuthStore.getState().setAccessToken(data.accessToken);
                    return data.accessToken;
                }
                return null;
            } finally {
                refreshPromise = null;
            }
        })();
    }
    return refreshPromise;
}
export async function apiRequest(path, options = {}, retry = true) {
    const { accessToken, orgId, clearSession } = useAuthStore.getState();
    const headers = new Headers(options.headers);
    if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
    }
    if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`);
    }
    if (orgId) {
        headers.set('x-org-id', orgId);
    }
    const res = await fetch(path, {
        ...options,
        headers,
        credentials: 'include',
    });
    if (res.status === 401 && retry && !path.includes('/auth/login') && !path.includes('/auth/register')) {
        const newToken = await tryRefreshToken();
        if (newToken) {
            return apiRequest(path, options, false);
        }
        clearSession();
    }
    if (!res.ok) {
        let payload = {};
        try {
            payload = await res.json();
        }
        catch {
            // ignore non-JSON body
        }
        throw new ApiError(res.status, payload.error?.code ?? 'HTTP_ERROR', payload.error?.message ?? `Request failed (${res.status})`, payload.error?.details);
    }
    if (res.status === 204)
        return undefined;
    return (await res.json());
}
export const api = {
    get: (path) => apiRequest(path),
    post: (path, body) => apiRequest(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
    patch: (path, body) => apiRequest(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
    del: (path) => apiRequest(path, { method: 'DELETE' }),
};
