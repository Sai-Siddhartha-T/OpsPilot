import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { EmptyState, Select } from '@/components/ui/primitives';
import { ApprovalCard } from './ApprovalCard.jsx';
import { useApprovals } from './useApprovals.js';

export function ApprovalQueue() {
  const [statusFilter, setStatusFilter] = useState('');
  const { data: res, isLoading } = useApprovals(statusFilter || undefined);
  const actions = res?.data ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          Action Approval Queue ({actions.length})
        </h2>
        <Select
          className="w-44"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="executing">Executing</option>
          <option value="executed">Executed</option>
          <option value="rejected">Rejected</option>
          <option value="failed">Failed</option>
        </Select>
      </div>

      {isLoading ? (
        <div className="text-xs font-mono text-slate-400">Loading approval records...</div>
      ) : actions.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title="No AI actions matching filter"
          description="Proposed consequential actions from JARVIS, MCP, and Workflows appear here for authorized human review."
        />
      ) : (
        <div className="space-y-3">
          {actions.map((act) => (
            <ApprovalCard key={act._id} action={act} />
          ))}
        </div>
      )}
    </div>
  );
}
