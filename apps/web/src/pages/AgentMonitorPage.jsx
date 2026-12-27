import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Bot, Cpu, DollarSign, Play, ShieldAlert, Zap } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Select, Textarea } from '@/components/ui/primitives';
import { AgentFlowGraph } from '@/components/agents/AgentFlowGraph.jsx';

const ROSTER = [
  { id: 'engineering_manager', label: 'Engineering Manager', role: 'Sprint health, risk, capacity' },
  { id: 'developer', label: 'Developer', role: 'Architecture, code, PR plans' },
  { id: 'code_review', label: 'Code Review', role: 'Diff analysis & correctness' },
  { id: 'qa', label: 'QA', role: 'Test matrices & regression' },
  { id: 'devops', label: 'DevOps', role: 'CI/CD, Docker, releases' },
  { id: 'sre', label: 'SRE', role: 'Incidents, SLOs, RCA' },
  { id: 'security', label: 'Security', role: 'Vulns, RBAC, secrets' },
  { id: 'documentation', label: 'Documentation', role: 'RFCs, runbooks, changelogs' },
];

export function AgentMonitorPage() {
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState('');
  const [collaborative, setCollaborative] = useState(true);
  const [llmProvider, setLlmProvider] = useState('gemini');
  const [error, setError] = useState(null);

  const { data: runsRes } = useQuery({
    queryKey: ['ai', 'runs'],
    queryFn: () => api.get('/api/v1/ai/runs'),
  });
  const { data: actionsRes } = useQuery({
    queryKey: ['ai', 'actions'],
    queryFn: () => api.get('/api/v1/ai/actions'),
  });

  const runs = runsRes?.data ?? [];
  const pendingCount = (actionsRes?.data ?? []).filter((a) => a.status === 'pending_approval').length;
  const totalTokens = runs.reduce((acc, r) => acc + (Number(r.totalTokens) || 0), 0);
  const totalCost = runs.reduce((acc, r) => acc + (Number(r.estimatedCostUsd) || 0), 0);
  const avgLatency = runs.length
    ? Math.round(runs.reduce((acc, r) => acc + (Number(r.totalLatencyMs) || 0), 0) / runs.length)
    : 0;

  const dispatchMutation = useMutation({
    mutationFn: () =>
      api.post('/api/v1/ai/run', {
        prompt,
        collaborative,
        llmProvider,
      }),
    onSuccess: () => {
      setError(null);
      setPrompt('');
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Agent dispatch failed'),
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Multi-Agent Workforce Monitor</h1>
        <p className="mt-1 text-sm text-slate-400">
          Parallel supervisor routing, workspace-isolated memory, evidence traces, and cost telemetry.
        </p>
      </div>

      {/* Telemetry KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard icon={<Activity className="h-4 w-4 text-accent-cyan" />} label="Agent Runs" value={runs.length} />
        <MetricCard icon={<Zap className="h-4 w-4 text-accent-indigo" />} label="Avg Latency" value={`${avgLatency} ms`} />
        <MetricCard icon={<Cpu className="h-4 w-4 text-emerald-400" />} label="Tokens Tracked" value={totalTokens.toLocaleString()} />
        <MetricCard
          icon={<DollarSign className="h-4 w-4 text-amber-400" />}
          label="Est. Cost / Pending HITL"
          value={`$${totalCost.toFixed(4)} • ${pendingCount}`}
        />
      </div>

      {/* 8-Agent Roster */}
      <Card className="space-y-3">
        <h2 className="text-sm font-semibold text-white">
          Live LangGraph Orchestration Topology (React Flow)
        </h2>
        <AgentFlowGraph />
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ROSTER.map((agent) => {
          const hitCount = runs.filter((r) => (r.targetAgents || [r.selectedAgent]).includes(agent.id)).length;
          return (
            <Card key={agent.id} className="p-4">
              <div className="flex items-center justify-between">
                <Bot className="h-4 w-4 text-accent-cyan" />
                <Badge className="font-mono text-[12px]">{hitCount} runs</Badge>
              </div>
              <p className="mt-2.5 text-sm font-semibold text-white">{agent.label}</p>
              <p className="mt-0.5 text-[12px] text-slate-400">{agent.role}</p>
            </Card>
          );
        })}
      </div>

      {/* Collaborative Run Composer */}
      <Card className="border-accent-cyan/20">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (prompt.trim()) dispatchMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={collaborative}
                onChange={(e) => setCollaborative(e.target.checked)}
                className="rounded border-border-subtle bg-canvas"
              />
              Parallel Multi-Agent Collaboration (Supervisor Fan-Out)
            </label>
            <Select className="w-48" value={llmProvider} onChange={(e) => setLlmProvider(e.target.value)}>
              <option value="gemini">Gemini (gemini-3.5-flash-lite)</option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="ollama">Ollama (Local)</option>
            </Select>
          </div>
          <Textarea
            placeholder="Example: Review PR security vulnerabilities, check regression test coverage, and draft a deployment checklist..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <Button type="submit" variant="cyan" size="sm" disabled={dispatchMutation.isPending}>
            <Play className="h-3.5 w-3.5" />
            {dispatchMutation.isPending ? 'Executing workforce...' : 'Dispatch Multi-Agent Run'}
          </Button>
        </form>
      </Card>

      {/* Run History */}
      {runs.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title="No multi-agent executions recorded"
          description="Dispatch a collaborative prompt above to inspect parallel specialist traces, latency, tokens, and evidence."
        />
      ) : (
        <div className="space-y-3">
          {runs.map((run) => (
            <Card key={run._id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(run.targetAgents?.length ? run.targetAgents : [run.selectedAgent]).map((ag) => (
                    <Badge key={ag} className="border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan font-mono text-[12px]">
                      {ag}
                    </Badge>
                  ))}
                  {run.provider && (
                    <Badge className="font-mono text-[12px]">{run.provider}/{run.model}</Badge>
                  )}
                </div>
                <div className="flex items-center gap-3 font-mono text-[12px] text-slate-400">
                  <span>{run.totalLatencyMs ?? 0}ms</span>
                  <span>{run.totalTokens ?? 0} tok</span>
                  <span>${Number(run.estimatedCostUsd ?? 0).toFixed(5)}</span>
                  <span className="text-slate-500">{formatRelativeTime(run.createdAt)}</span>
                </div>
              </div>
              <p className="text-xs font-medium text-white">{run.prompt}</p>
              {(run.agentMessages || []).length > 0 && (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {run.agentMessages.map((msg, i) => (
                    <div key={i} className="rounded-lg border border-border-subtle bg-canvas/70 p-3 text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-slate-200">{msg.agentTitle}</span>
                        <Badge className="font-mono text-[12px]">{msg.status}</Badge>
                      </div>
                      <p className="line-clamp-3 text-slate-400">{msg.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function MetricCard({ icon, label, value }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <span className="text-[12px] text-slate-400">{label}</span>
        {icon}
      </div>
      <p className="mt-2 font-mono text-xl font-bold text-white">{value}</p>
    </Card>
  );
}
