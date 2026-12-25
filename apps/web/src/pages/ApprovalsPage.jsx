import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, ShieldAlert, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';

export function ApprovalsPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState(null);

  const { data: actionsRes } = useQuery({
    queryKey: ['ai', 'actions'],
    queryFn: () => api.get('/api/v1/ai/actions'),
  });
  const { data: runsRes } = useQuery({
    queryKey: ['ai', 'runs'],
    queryFn: () => api.get('/api/v1/ai/runs'),
  });

  const decide = useMutation({
    mutationFn: ({ id, decision }) => api.post(`/api/v1/ai/actions/${id}/${decision}`, {}),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
      void queryClient.invalidateQueries({ queryKey: ['work-items'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Decision failed'),
  });

  const actions = actionsRes?.data ?? [];
  const runs = runsRes?.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">AI Approvals & Runs</h1>
        <p className="mt-1 text-sm text-slate-400">
          Human-in-the-loop governance queue for consequential AI actions and recent LangGraph traces.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          Action Approval Queue ({actions.length})
        </h2>
        {actions.length === 0 ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="No AI actions pending"
            description="When an agent proposes a consequential write (such as creating a task or commenting on a PR), it pauses here for authorized human approval."
          />
        ) : (
          <div className="space-y-3">
            {actions.map((act) => (
              <Card key={act._id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{act.title}</span>
                      <Badge className="font-mono text-[10px]">{act.actionType}</Badge>
                      <Badge className="font-mono text-[10px] uppercase">{act.riskLevel}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{act.rationale}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {act.status === 'pending_approval' ? (
                      <>
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-500 text-white"
                          onClick={() => decide.mutate({ id: act._id, decision: 'approve' })}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => decide.mutate({ id: act._id, decision: 'reject' })}
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </>
                    ) : (
                      <Badge className="font-mono text-[10px] uppercase">{act.status}</Badge>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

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
