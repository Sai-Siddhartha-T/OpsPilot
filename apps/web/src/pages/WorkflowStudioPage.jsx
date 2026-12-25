import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, GitMerge, Play, Plus, ShieldAlert, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';

const NODE_COLORS = {
  trigger: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  agent: 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan',
  condition: 'border-purple-500/40 bg-purple-500/10 text-purple-300',
  approval: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  action: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
};

export function WorkflowStudioPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState(null);

  const { data: templatesRes } = useQuery({
    queryKey: ['workflows', 'templates'],
    queryFn: () => api.get('/api/v1/workflows/templates'),
  });
  const { data: workflowsRes } = useQuery({
    queryKey: ['workflows', 'list'],
    queryFn: () => api.get('/api/v1/workflows'),
  });
  const { data: execsRes } = useQuery({
    queryKey: ['workflows', 'executions'],
    queryFn: () => api.get('/api/v1/workflows/executions'),
  });

  const templates = templatesRes?.data ?? [];
  const workflows = workflowsRes?.data ?? [];
  const executions = execsRes?.data ?? [];

  const installTemplate = useMutation({
    mutationFn: (tpl) =>
      api.post('/api/v1/workflows', {
        name: tpl.name,
        description: tpl.description,
        triggerType: tpl.triggerType,
        triggerEvent: tpl.triggerEvent,
        nodes: tpl.nodes,
      }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create workflow'),
  });

  const runWorkflow = useMutation({
    mutationFn: (id) => api.post(`/api/v1/workflows/${id}/run`, {}),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['workflows', 'executions'] });
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Execution failed'),
  });

  const resumeExec = useMutation({
    mutationFn: ({ id, decision }) =>
      api.post(`/api/v1/workflows/executions/${id}/resume`, { decision }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['workflows', 'executions'] });
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Resume failed'),
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Workflow Automation Studio</h1>
        <p className="mt-1 text-sm text-slate-400">
          Multi-step event/schedule pipelines with AI agent nodes, human approval pauses, and resumable execution history.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Templates */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Starter Templates</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {templates.map((tpl) => (
            <Card key={tpl.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">{tpl.name}</h3>
                  <p className="mt-1 text-xs text-slate-400">{tpl.description}</p>
                </div>
                <Button size="sm" variant="cyan" onClick={() => installTemplate.mutate(tpl)}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {tpl.nodes.map((n, i) => (
                  <span key={n.id} className="inline-flex items-center gap-1.5">
                    <span className={`rounded-md border px-2 py-1 text-[10px] font-medium ${NODE_COLORS[n.type] || ''}`}>
                      {n.label}
                    </span>
                    {i < tpl.nodes.length - 1 && <ArrowRight className="h-3 w-3 text-slate-600" />}
                  </span>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Active Workflows */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Configured Workflows ({workflows.length})</h2>
        {workflows.length === 0 ? (
          <EmptyState
            icon={<GitMerge className="h-5 w-5" />}
            title="No workflows configured yet"
            description="Add a starter template above to run multi-agent pipelines with human approval checkpoints."
          />
        ) : (
          <div className="space-y-3">
            {workflows.map((wf) => (
              <Card key={wf._id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{wf.name}</span>
                      <Badge className="font-mono text-[10px]">{wf.triggerType}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">{wf.description}</p>
                  </div>
                  <Button size="sm" onClick={() => runWorkflow.mutate(wf._id)}>
                    <Play className="h-3.5 w-3.5" /> Run Now
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {wf.nodes.map((n, i) => (
                    <span key={n.id} className="inline-flex items-center gap-1.5">
                      <span className={`rounded-md border px-2 py-1 text-[10px] font-medium ${NODE_COLORS[n.type] || ''}`}>
                        {n.label}
                      </span>
                      {i < wf.nodes.length - 1 && <ArrowRight className="h-3 w-3 text-slate-600" />}
                    </span>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Executions */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Execution History ({executions.length})</h2>
        {executions.length === 0 ? (
          <Card className="text-xs text-slate-500">No workflow executions yet.</Card>
        ) : (
          <div className="space-y-3">
            {executions.map((ex) => (
              <Card key={ex._id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{ex.workflowName}</span>
                    <Badge className="font-mono text-[10px] uppercase">{ex.status}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    {ex.status === 'awaiting_approval' && (
                      <>
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-500 text-white"
                          onClick={() => resumeExec.mutate({ id: ex._id, decision: 'approve' })}
                        >
                          <Check className="h-3.5 w-3.5" /> Approve & Resume
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => resumeExec.mutate({ id: ex._id, decision: 'reject' })}
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </>
                    )}
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatRelativeTime(ex.createdAt)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(ex.stepLogs || []).map((log, i) => (
                    <span
                      key={i}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] ${
                        log.status === 'awaiting_approval'
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                          : log.status === 'rejected'
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                            : 'border-border-subtle bg-canvas/70 text-slate-300'
                      }`}
                    >
                      {log.status === 'awaiting_approval' && <ShieldAlert className="h-3 w-3" />}
                      {log.label}: {log.status}
                    </span>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
