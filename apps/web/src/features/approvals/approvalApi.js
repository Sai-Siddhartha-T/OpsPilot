import { api } from '@/lib/api';

export const approvalApi = {
  list: (status) =>
    api.get(status ? `/api/v1/ai/actions?status=${encodeURIComponent(status)}` : '/api/v1/ai/actions'),
  getById: (id) => api.get(`/api/v1/ai/actions/${id}`),
  approve: ({ id, payloadVersion, note }) =>
    api.post(`/api/v1/ai/actions/${id}/approve`, {
      payloadVersion,
      note: note || undefined,
    }),
  reject: ({ id, note }) =>
    api.post(`/api/v1/ai/actions/${id}/reject`, {
      note: note || undefined,
    }),
};
