import { useAuthStore } from '@/store/useAuthStore';
import { createAuthenticatedFetcher } from './authenticatedFetch.js';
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
const authFetcher = createAuthenticatedFetcher({
    getAuthState: () => {
        const { accessToken, orgId } = useAuthStore.getState();
        return { accessToken, orgId };
    },
    setAccessToken: (accessToken) => useAuthStore.getState().setAccessToken(accessToken),
    clearSession: () => useAuthStore.getState().clearSession(),
    fetchImpl: (...args) => fetch(...args),
});

export const refreshAccessToken = async () => {
    const token = await authFetcher.refreshAccessToken();
    if (!token) useAuthStore.getState().clearSession();
    return token;
};
export const apiFetch = (path, options = {}) => authFetcher.authenticatedFetch(path, options);

export async function apiRequest(path, options = {}) {
    const res = await authFetcher.authenticatedFetch(path, options);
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
