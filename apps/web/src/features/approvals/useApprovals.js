import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/useAuthStore';
import { approvalApi } from './approvalApi.js';

export function useApprovals(status, workspaceId = null) {
  const orgId = useAuthStore((s) => s.orgId);
  return useQuery({
    queryKey: workspaceId
      ? ['approvals', orgId, workspaceId, status || 'all']
      : ['approvals', orgId, status || 'all'],
    queryFn: () => approvalApi.list(status, workspaceId),
    enabled: Boolean(orgId),
    staleTime: 10_000,
  });
}

export function useApproval(requestId, initialData) {
  return useQuery({
    queryKey: ['approval', requestId],
    queryFn: () => approvalApi.getById(requestId),
    enabled: Boolean(requestId),
    initialData: initialData ? { data: initialData } : undefined,
    staleTime: 10_000,
  });
}
