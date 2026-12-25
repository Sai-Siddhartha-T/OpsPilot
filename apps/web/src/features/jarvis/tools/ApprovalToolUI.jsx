import { ApprovalCard } from '@/features/approvals/ApprovalCard.jsx';
import { useApproval } from '@/features/approvals/useApprovals.js';

/**
 * External tool UI renderer for `request_human_approval` (registered via defineToolkit).
 * Fetches authoritative AIActionRequest state solely from TanStack Query by `requestId`.
 */
export function ApprovalToolUI({ args, action: directAction }) {
  const requestId = args?.requestId || directAction?._id;
  const { data, isLoading } = useApproval(requestId, directAction);
  const action = data?.data || directAction;

  if (!requestId) return null;

  if (isLoading && !action) {
    return (
      <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.04] px-3 py-2 text-[11px] text-amber-200">
        Loading approval request #{String(requestId).slice(-6)}...
      </div>
    );
  }

  if (!action) return null;
  return <ApprovalCard action={action} compact />;
}
