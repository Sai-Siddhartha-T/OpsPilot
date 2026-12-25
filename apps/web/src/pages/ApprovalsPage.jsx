import { useQuery } from '@tanstack/react-query';
import { Bot } from 'lucide-react';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Card } from '@/components/ui/primitives';
import { ApprovalQueue } from '@/features/approvals/ApprovalQueue.jsx';
import { ApprovalSummary } from '@/features/approvals/ApprovalSummary.jsx';
import { useApprovals } from '@/features/approvals/useApprovals.js';

export function ApprovalsPage() {
  const { data: approvalsRes } = useApprovals();
  const { data: runsRes } = useQuery({
    queryKey: ['ai', 'runs'],
    queryFn: () => api.get('/api/v1/ai/runs'),
  });

  const actions = approvalsRes?.data ?? [];
  const runs = runsRes?.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">AI Approvals & Runs</h1>
        <p className="mt-1 text-sm text-slate-400">
          Human-in-the-loop governance queue synchronized live with the JARVIS Drawer via Socket.IO and TanStack Query.
        </p>
      </div>

      <ApprovalSummary actions={actions} />
      <ApprovalQueue />

      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Bot className="h-4 w-4 text-accent-cyan" />
          Recent Agent Runs ({runs.length})
        </h2>
        <div className="space-y-2">
          {runs.map((run) => (
            <Card key={run._id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Badge className="border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan">
                    {run.agentTitle || run.selectedAgent}
                  </Badge>
                  <span className="truncate max-w-md text-slate-200">{run.prompt}</span>
                </div>
                <span className="font-mono text-[10px] text-slate-500">
                  {formatRelativeTime(run.createdAt)}
                </span>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
