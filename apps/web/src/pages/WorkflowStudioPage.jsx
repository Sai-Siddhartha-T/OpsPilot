import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, GitMerge, Play, Plus, ShieldAlert, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { HudModuleHeader } from '@/components/hud/HudModuleHeader.jsx';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';

const NODE_META = {
  trigger: { code: 'TRG', border: 'border-core-ice/50', text: 'text-core-ice', dot: 'bg-core-ice' },
  agent: { code: 'AGT', border: 'border-core-cyan/55', text: 'text-core-cyan', dot: 'bg-core-cyan' },
  condition: { code: 'CND', border: 'border-line-strong', text: 'text-ink-primary', dot: 'bg-ink-secondary' },
  approval: { code: 'HITL', border: 'border-core-amber/55', text: 'text-core-amber', dot: 'bg-core-amber' },
  action: { code: 'ACT', border: 'border-core-mint/55', text: 'text-core-mint', dot: 'bg-core-mint' },
};

function CircuitPipeline({ nodes = [] }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-2">
      {nodes.map((n, i) => {
        const meta = NODE_META[n.type] || NODE_META.condition;
        return (
          <div key={n.id} className="inline-flex items-center gap-2">
            <div
              className={`inline-flex items-center gap-2 rounded-lg border bg-surface-elevated/90 px-2.5 py-1.5 shadow-specular ${meta.border}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
              <span className={`font-mono text-[12px] font-semibold tracking-[0.1em] ${meta.text}`}>
                {meta.code}
              </span>
              <span className="h-3 w-px bg-line-subtle" />
              <span className="text-[12px] font-medium text-ink-primary">{n.label}</span>
            </div>
            {i < nodes.length - 1 && (
              <span className="hidden sm:inline-block hud-rail-line" aria-hidden="true" />
            )}
          </div>
        );
      })}
    </div>
  );
}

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
    <div className="mx-auto max-w-[1500px] space-y-6">
      <HudModuleHeader
        sector="SECTOR 14 // WORKFLOW ENGINE"
        title="Workflow Automation Studio"
        subtitle="Multi-step event and schedule pipelines with AI agent nodes, HITL approval gates, and resumable execution history."
        metrics={[
          { label: 'Templates', value: templates.length, color: '#35D7FF' },
          { label: 'Configured', value: workflows.length, color: '#55E6C1' },
          { label: 'Executions', value: executions.length, color: '#8AE7FF' },
        ]}
      />

      {error && (
        <div className="hud-panel border-core-red/45 bg-core-red/10 px-4 py-2.5 font-mono text-xs text-core-red">
          {error}
        </div>
      )}

      {/* Templates */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="tech-label text-core-cyan">01 // BLUEPRINT TEMPLATES</span>
          <div className="h-px flex-1 bg-line-subtle" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {templates.map((tpl, idx) => (
            <Card key={tpl.id} className="tech-brackets space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-[12px] uppercase tracking-[0.2em] text-core-cyan/75">
                    BP.{String(idx + 1).padStart(2, '0')} // {tpl.triggerType}
                  </span>
                  <h3 className="mt-1 font-display text-sm font-semibold text-ink-primary">
                    {tpl.name}
                  </h3>
                  <p className="mt-1 text-xs text-ink-secondary">{tpl.description}</p>
                </div>
                <Button size="sm" variant="cyan" onClick={() => installTemplate.mutate(tpl)}>
                  <Plus className="h-3.5 w-3.5" /> Deploy
                </Button>
              </div>
              <CircuitPipeline nodes={tpl.nodes} />
            </Card>
          ))}
        </div>
      </section>

      {/* Active Workflows */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="tech-label text-core-mint">
            02 // CONFIGURED PIPELINES ({workflows.length})
          </span>
          <div className="h-px flex-1 bg-line-subtle" />
        </div>
        {workflows.length === 0 ? (
          <EmptyState
            icon={<GitMerge className="h-6 w-6" />}
            title="No workflows configured yet"
            description="Deploy a blueprint template above to run multi-agent pipelines with human approval checkpoints."
          />
        ) : (
          <div className="space-y-3">
            {workflows.map((wf) => (
              <Card key={wf._id} className="tech-brackets space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-semibold text-ink-primary">
                        {wf.name}
                      </span>
                      <Badge className="border-core-cyan/35 text-core-cyan">{wf.triggerType}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-secondary">{wf.description}</p>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => runWorkflow.mutate(wf._id)}>
                    <Play className="h-3.5 w-3.5" /> Execute
                  </Button>
                </div>
                <CircuitPipeline nodes={wf.nodes} />
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Executions */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="tech-label">03 // EXECUTION HISTORY ({executions.length})</span>
          <div className="h-px flex-1 bg-line-subtle" />
        </div>
        <Card className="p-0 overflow-hidden">
          {executions.length === 0 ? (
            <p className="p-5 font-mono text-xs text-ink-muted">
              No workflow executions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-line-subtle">
              {executions.map((ex) => (
                <div
                  key={ex._id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-core-cyan/[0.03]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[12px] font-medium text-ink-primary">
                        {ex.workflowName || ex.workflowId}
                      </span>
                      <Badge
                        className={
                          ex.status === 'paused_approval'
                            ? 'border-core-amber/45 bg-core-amber/10 text-core-amber'
                            : ex.status === 'completed'
                              ? 'border-core-mint/45 bg-core-mint/10 text-core-mint'
                              : 'border-line-subtle text-ink-secondary'
                        }
                      >
                        {ex.status === 'paused_approval' && (
                          <ShieldAlert className="h-3 w-3" />
                        )}
                        {ex.status}
                      </Badge>
                    </div>
                    <p className="font-mono text-[12px] text-ink-muted">
                      Started {formatRelativeTime(ex.createdAt)} • Step {ex.currentStepIndex ?? 0}
                    </p>
                  </div>
                  {ex.status === 'paused_approval' && (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="cyan"
                        onClick={() => resumeExec.mutate({ id: ex._id, decision: 'approved' })}
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => resumeExec.mutate({ id: ex._id, decision: 'rejected' })}
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}
