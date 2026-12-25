import { ApprovalCard } from '@/features/approvals/ApprovalCard.jsx';

/**
 * Tool UI renderer binding `request_human_approval` tool records
 * directly to the shared TanStack Query-backed ApprovalCard.
 */
export function ApprovalToolUI({ action }) {
  if (!action) return null;
  return <ApprovalCard action={action} compact />;
}
