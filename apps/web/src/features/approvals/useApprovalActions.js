import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuthStore } from '@/store/useAuthStore';
import { approvalApi } from './approvalApi.js';

export function useApprovalActions() {
  const queryClient = useQueryClient();
  const orgId = useAuthStore((s) => s.orgId);

  const syncRecord = (record) => {
    if (record?._id) {
      queryClient.setQueryData(['approval', record._id], { data: record });
    }
    void queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['ai'] });
    void queryClient.invalidateQueries({ queryKey: ['work-items'] });
  };

  const approveMutation = useMutation({
    mutationFn: ({ id, payloadVersion, payloadHash, note }) =>
      approvalApi.approve({ id, payloadVersion, payloadHash, note }),
    onSuccess: (res) => {
      syncRecord(res.data);
      if (res.data?.status === 'executed') {
        toast.success(`Executed successfully: ${res.data.title}`);
      } else {
        toast.success(`Approved: ${res.data?.title || 'AI Action'}`);
      }
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
      toast.error(err?.message || 'Approval failed');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, note }) => approvalApi.reject({ id, note }),
    onSuccess: (res) => {
      syncRecord(res.data);
      toast.info(`Rejected: ${res.data?.title || 'AI Action'}`);
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
      toast.error(err?.message || 'Rejection failed');
    },
  });

  return { approveMutation, rejectMutation };
}
