import { api } from '@/lib/api';

export const approvalApi = {
  list: (status, workspaceId) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (workspaceId) params.set('workspaceId', workspaceId);
    const qs = params.toString();
    return api.get(qs ? `/api/v1/ai/actions?${qs}` : '/api/v1/ai/actions');
  },
  getById: (id) => api.get(`/api/v1/ai/actions/${id}`),
  approve: ({ id, payloadVersion, payloadHash, note }) =>
    api.post(`/api/v1/ai/actions/${id}/approve`, {
      payloadVersion,
      payloadHash: payloadHash || undefined,
      note: note || undefined,
    }),
  reject: ({ id, note }) =>
    api.post(`/api/v1/ai/actions/${id}/reject`, {
      note: note || undefined,
    }),
};
