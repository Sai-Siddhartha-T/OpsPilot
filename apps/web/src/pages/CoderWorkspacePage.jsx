import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CircleDashed,
  Code2,
  GitPullRequest,
  Lock,
  Play,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Select, Textarea } from '@/components/ui/primitives';

export function CoderWorkspacePage() {
  const queryClient = useQueryClient();
  const [repoFullName, setRepoFullName] = useState('');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [llmProvider, setLlmProvider] = useState('gemini');
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);

  const { data: statusRes } = useQuery({
    queryKey: ['coder', 'status'],
    queryFn: () => api.get('/api/v1/coder/status'),
  });
  const { data: reposRes } = useQuery({
    queryKey: ['github', 'repos'],
    queryFn: () => api.get('/api/v1/github/repositories'),
  });
  const { data: sessionsRes } = useQuery({
    queryKey: ['coder', 'sessions'],
    queryFn: () => api.get('/api/v1/coder/sessions'),
  });

  const status = statusRes?.data;
  const repos = reposRes?.data ?? [];
  const sessions = sessionsRes?.data ?? [];
  const activeSession = sessions.find((s) => s._id === selectedId) || sessions[0] || null;

  const createSession = useMutation({
    mutationFn: () =>
      api.post('/api/v1/coder/sessions', {
        repoFullName: repoFullName || repos[0]?.fullName,
        taskPrompt,
        llmProvider,
      }),
    onSuccess: (res) => {
      setError(null);
      setTaskPrompt('');
      setSelectedId(res.data._id);
      void queryClient.invalidateQueries({ queryKey: ['coder', 'sessions'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to start coding session'),
  });

  const requestPr = useMutation({
    mutationFn: (id) => api.post(`/api/v1/coder/sessions/${id}/request-pr`, {}),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['coder', 'sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'PR approval request failed'),
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Autonomous Developer Workforce
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Controlled repo tools, isolated Docker sandbox (<code className="font-mono">--network=none</code>), and human-approved PR creation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            className={
              status?.dockerSandboxAvailable
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }
          >
            {status?.dockerSandboxAvailable ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <CircleDashed className="h-3 w-3" />
            )}
            Docker Sandbox: {status?.dockerSandboxAvailable ? 'Ready' : 'Offline'}
          </Badge>
          <Badge className="font-mono text-[10px]">
            <Lock className="h-3 w-3" /> {status?.allowedTools?.length ?? 12} gated tools
          </Badge>
        </div>
      </div>

      {/* New Session Composer */}
      <Card className="border-accent-cyan/20 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createSession.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {repos.length > 0 ? (
              <Select
                value={repoFullName || repos[0]?.fullName || ''}
                onChange={(e) => setRepoFullName(e.target.value)}
              >
                {repos.map((r) => (
                  <option key={r._id} value={r.fullName}>
                    {r.fullName}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                required
                placeholder="owner/repo (e.g., acme/opspilot)"
                value={repoFullName}
                onChange={(e) => setRepoFullName(e.target.value)}
              />
            )}
            <Select value={llmProvider} onChange={(e) => setLlmProvider(e.target.value)}>
              <option value="gemini">Gemini (gemini-3.8-flash)</option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="ollama">Ollama (Local)</option>
            </Select>
            <Button type="submit" variant="cyan" disabled={createSession.isPending}>
              <Play className="h-3.5 w-3.5" />
              {createSession.isPending ? 'Planning...' : 'Launch Coding Session'}
            </Button>
          </div>
          <Textarea
            required
            className="min-h-[82px]"
            placeholder="Describe the engineering task (e.g., Add rate limiting middleware and unit tests to webhook handler)..."
            value={taskPrompt}
            onChange={(e) => setTaskPrompt(e.target.value)}
          />
          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
        </form>
      </Card>

      {/* Sessions & Detail */}
      {sessions.length === 0 ? (
        <EmptyState
          icon={<Code2 className="h-5 w-5" />}
          title="No autonomous coding sessions yet"
          description="Launch a session above to plan edits across a repository using controlled tools and HITL PR approvals."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-2.5">
            {sessions.map((s) => (
              <button
                key={s._id}
                onClick={() => setSelectedId(s._id)}
                className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                  activeSession?._id === s._id
                    ? 'border-accent-cyan/40 bg-accent-cyan/5'
                    : 'border-border-subtle bg-surface/70 hover:border-border-strong'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-accent-cyan truncate">
                    {s.repoFullName}
                  </span>
                  <Badge className="font-mono text-[10px] uppercase">{s.status}</Badge>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs font-medium text-slate-100">
                  {s.taskPrompt}
                </p>
                <p className="mt-2 font-mono text-[10px] text-slate-500">
                  {formatRelativeTime(s.createdAt)}
                </p>
              </button>
            ))}
          </div>

          {activeSession && (
            <Card className="lg:col-span-2 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge className="font-mono text-[10px] border-accent-cyan/30 text-accent-cyan">
                      {activeSession.branchName}
                    </Badge>
                    <Badge className="font-mono text-[10px] uppercase">{activeSession.status}</Badge>
                  </div>
                  <h2 className="mt-2 text-base font-semibold text-white">
                    {activeSession.taskPrompt}
                  </h2>
                </div>
                <Button
                  size="sm"
                  onClick={() => requestPr.mutate(activeSession._id)}
                  disabled={
                    requestPr.isPending || activeSession.status === 'awaiting_approval'
                  }
                >
                  <GitPullRequest className="h-3.5 w-3.5" />
                  {activeSession.status === 'awaiting_approval'
                    ? 'Awaiting Approval'
                    : 'Request PR (HITL)'}
                </Button>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Implementation Plan
                </p>
                <p className="mb-3 text-xs text-slate-300">{activeSession.summary}</p>
                <ol className="list-decimal space-y-1.5 pl-5 text-xs text-slate-300">
                  {(activeSession.plan || []).map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              {(activeSession.proposedEdits || []).length > 0 && (
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Proposed File Edits
                  </p>
                  <div className="space-y-2">
                    {activeSession.proposedEdits.map((edit, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-border-subtle bg-canvas/70 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-accent-cyan">{edit.filePath}</span>
                          <Badge className="font-mono text-[10px]">{edit.action}</Badge>
                        </div>
                        <p className="mt-1 text-slate-400">{edit.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <Terminal className="h-3.5 w-3.5" /> Tool Execution Trace
                </p>
                <div className="space-y-1.5">
                  {(activeSession.toolSteps || []).map((step, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded-lg border border-border-subtle bg-canvas/60 px-3 py-2 text-xs"
                    >
                      <span className="font-mono text-slate-200">{step.tool}</span>
                      <span className="text-slate-400 truncate max-w-sm mx-3">
                        {step.resultSummary}
                      </span>
                      <Badge className="font-mono text-[10px]">{step.status}</Badge>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-300">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Sandbox limits: --network=none, 512MB RAM, 1 CPU, read-only rootfs, zero host credentials.
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
