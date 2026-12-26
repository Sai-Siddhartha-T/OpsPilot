import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  ExternalLink,
  GitPullRequest,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Select, Textarea } from '@/components/ui/primitives';

const STATUS_BADGE_CLASS = {
  planned: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  running: 'border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan',
  policy_blocked: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  awaiting_approval: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  pr_opened: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  rejected: 'border-slate-500/40 bg-slate-700/30 text-slate-300',
  failed: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
};

function ProposedEditCard({ edit }) {
  const hasCode = Boolean(edit?.content && String(edit.content).trim().length > 0);
  const [expanded, setExpanded] = useState(hasCode);
  const [copied, setCopied] = useState(false);

  const lineCount = hasCode ? String(edit.content).split('\n').length : 0;

  const handleCopy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(String(edit.content || ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div className="rounded-lg border border-border-subtle bg-canvas/70 overflow-hidden">
      <button
        type="button"
        onClick={() => hasCode && setExpanded((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs ${
          hasCode ? 'hover:bg-white/[0.03] cursor-pointer' : 'cursor-default'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {hasCode ? (
            expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )
          ) : null}
          <span className="truncate font-mono text-accent-cyan">{edit.filePath}</span>
          {hasCode && (
            <span className="shrink-0 font-mono text-[10px] text-slate-500">
              {lineCount} lines
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {edit.language && edit.language !== 'text' && (
            <Badge className="font-mono text-[10px] text-slate-400">{edit.language}</Badge>
          )}
          <Badge className="font-mono text-[10px]">{edit.action}</Badge>
          {hasCode && (
            <span
              role="button"
              tabIndex={0}
              onClick={handleCopy}
              onKeyDown={(e) => e.key === 'Enter' && void handleCopy(e)}
              title="Copy generated file"
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            </span>
          )}
        </div>
      </button>
      <p className="border-t border-border-subtle/50 px-3 py-1.5 text-[11px] text-slate-400">
        {edit.description}
      </p>
      {hasCode && expanded && (
        <pre className="max-h-72 overflow-auto border-t border-border-subtle bg-[#0a0f18] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
          <code>{edit.content}</code>
        </pre>
      )}
      {!hasCode && (
        <p className="border-t border-border-subtle/40 bg-amber-500/5 px-3 py-1.5 text-[10px] text-amber-300/90">
          No generated file content attached (planner-only session). Launch a new session to generate reviewable source code.
        </p>
      )}
    </div>
  );
}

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
  const defaultModels = status?.defaultModels || {
    gemini: 'gemini-3.5-flash-lite',
    openai: 'gpt-4o-mini',
    anthropic: 'claude-3-5-sonnet',
    ollama: 'llama3.1',
  };

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['coder', 'sessions'] });
    void queryClient.invalidateQueries({ queryKey: ['ai'] });
    void queryClient.invalidateQueries({ queryKey: ['approvals'] });
  };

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
      refreshAll();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to start coding session'),
  });

  const requestPr = useMutation({
    mutationFn: (id) => api.post(`/api/v1/coder/sessions/${id}/request-pr`, { draft: true }),
    onSuccess: () => {
      setError(null);
      refreshAll();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'PR approval request failed'),
  });

  const approveAction = useMutation({
    mutationFn: ({ actionId, payloadVersion, payloadHash }) =>
      api.post(`/api/v1/ai/actions/${actionId}/approve`, {
        note: 'Approved from Autonomous Developer Workforce',
        ...(payloadVersion !== undefined ? { payloadVersion } : {}),
        ...(payloadHash ? { payloadHash } : {}),
      }),
    onSuccess: () => {
      setError(null);
      refreshAll();
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Approval execution failed');
      refreshAll();
    },
  });

  const rejectAction = useMutation({
    mutationFn: (actionId) =>
      api.post(`/api/v1/ai/actions/${actionId}/reject`, {
        note: 'Rejected from Dev Workforce for revision',
      }),
    onSuccess: () => {
      setError(null);
      refreshAll();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to reject action'),
  });

  const cancelSession = useMutation({
    mutationFn: (id) =>
      api.post(`/api/v1/coder/sessions/${id}/cancel`, { note: 'Reset by engineer from Dev Workforce' }),
    onSuccess: () => {
      setError(null);
      refreshAll();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to cancel session'),
  });

  const isBusy =
    requestPr.isPending ||
    approveAction.isPending ||
    rejectAction.isPending ||
    cancelSession.isPending;

  const activePolicy = activeSession?.policyReport || null;
  const activeApprovalId = activeSession?.approvalActionId || null;
  const activeApproval = activeSession?.approvalAction || null;
  const activeError =
    activeSession?.errorMessage || activeApproval?.executionResult?.error || null;
  const hasGeneratedCode = Boolean(activePolicy?.filesWithContent > 0);
  const canInlineDecide =
    activeSession?.status === 'awaiting_approval' &&
    Boolean(activeApprovalId) &&
    activeApproval?.status !== 'failed' &&
    activeApproval?.status !== 'rejected' &&
    activeApproval?.status !== 'cancelled' &&
    activeApproval?.status !== 'executed';
  const canRetryPr =
    (activeSession?.status === 'failed' ||
      activeSession?.status === 'rejected' ||
      activeApproval?.status === 'failed') &&
    hasGeneratedCode &&
    activePolicy?.passed !== false;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Autonomous Developer Workforce
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Code generation, SOC 2 CC6.8 policy & secret gate, isolated sandbox, and human-approved draft PRs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            title={status?.sandboxNote || ''}
            className={
              status?.dockerSandboxAvailable
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan'
            }
          >
            {status?.dockerSandboxAvailable ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <ShieldCheck className="h-3 w-3" />
            )}
            {status?.dockerSandboxAvailable ? 'Docker Sandbox: Ready' : 'Policy Gate: Active'}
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
            <div>
              <label htmlFor="coder-repo" className="sr-only">
                Repository
              </label>
              {repos.length > 0 ? (
                <Select
                  id="coder-repo"
                  name="repoFullName"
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
                  id="coder-repo"
                  name="repoFullName"
                  required
                  placeholder="owner/repo (e.g., acme/opspilot)"
                  value={repoFullName}
                  onChange={(e) => setRepoFullName(e.target.value)}
                />
              )}
            </div>
            <div>
              <label htmlFor="coder-provider" className="sr-only">
                LLM Provider
              </label>
              <Select
                id="coder-provider"
                name="llmProvider"
                value={llmProvider}
                onChange={(e) => setLlmProvider(e.target.value)}
              >
                <option value="gemini">Gemini ({defaultModels.gemini})</option>
                <option value="openai">OpenAI ({defaultModels.openai})</option>
                <option value="anthropic">Anthropic ({defaultModels.anthropic})</option>
                <option value="ollama">Ollama ({defaultModels.ollama})</option>
              </Select>
            </div>
            <Button type="submit" variant="cyan" disabled={createSession.isPending}>
              <Play className="h-3.5 w-3.5" />
              {createSession.isPending ? 'Generating code...' : 'Launch Coding Session'}
            </Button>
          </div>
          <div>
            <label htmlFor="coder-prompt" className="sr-only">
              Engineering task description
            </label>
            <Textarea
              id="coder-prompt"
              name="taskPrompt"
              required
              className="min-h-[82px]"
              placeholder="Describe the engineering task (e.g., Add rate limiting middleware and unit tests to webhook handler)..."
              value={taskPrompt}
              onChange={(e) => setTaskPrompt(e.target.value)}
            />
          </div>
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
          description="Launch a session above to generate reviewable code, pass the SOC 2 policy gate, and open human-approved draft PRs."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-2.5">
            {sessions.map((s) => (
              <button
                key={s._id}
                type="button"
                onClick={() => setSelectedId(s._id)}
                className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                  activeSession?._id === s._id
                    ? 'border-accent-cyan/40 bg-accent-cyan/5'
                    : 'border-border-subtle bg-surface/70 hover:border-border-strong'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[10px] text-accent-cyan">
                    {s.repoFullName}
                  </span>
                  <Badge
                    className={`font-mono text-[10px] uppercase ${
                      STATUS_BADGE_CLASS[s.status] || ''
                    }`}
                  >
                    {s.status.replace(/_/g, ' ')}
                  </Badge>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs font-medium text-slate-100">
                  {s.taskPrompt}
                </p>
                <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-500">
                  <span>{formatRelativeTime(s.createdAt)}</span>
                  {s.model && <span className="truncate max-w-[140px]">{s.model}</span>}
                </div>
              </button>
            ))}
          </div>

          {activeSession && (
            <Card className="lg:col-span-2 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="font-mono text-[10px] border-accent-cyan/30 text-accent-cyan">
                      {activeSession.branchName}
                    </Badge>
                    <Badge
                      className={`font-mono text-[10px] uppercase ${
                        STATUS_BADGE_CLASS[activeSession.status] || ''
                      }`}
                    >
                      {activeSession.status.replace(/_/g, ' ')}
                    </Badge>
                    {activeSession.pullRequestUrl && (
                      <a
                        href={activeSession.pullRequestUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <GitPullRequest className="h-3 w-3" />
                        PR #{activeSession.pullRequestNumber}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                  <h2 className="mt-2 text-base font-semibold text-white">
                    {activeSession.taskPrompt}
                  </h2>
                  {activeError && (
                    <p className="mt-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
                      {activeError}
                    </p>
                  )}
                </div>

                {/* Actionable HITL controls */}
                <div className="flex flex-wrap items-center gap-2">
                  {activeSession.status === 'planned' && (
                    <Button
                      size="sm"
                      variant="cyan"
                      onClick={() => requestPr.mutate(activeSession._id)}
                      disabled={isBusy}
                    >
                      <GitPullRequest className="h-3.5 w-3.5" />
                      {requestPr.isPending ? 'Requesting...' : 'Request Draft PR (HITL)'}
                    </Button>
                  )}
                  {canRetryPr && (
                    <Button
                      size="sm"
                      variant="cyan"
                      onClick={() => requestPr.mutate(activeSession._id)}
                      disabled={isBusy}
                    >
                      <GitPullRequest className="h-3.5 w-3.5" />
                      {requestPr.isPending ? 'Retrying...' : 'Retry Draft PR (HITL)'}
                    </Button>
                  )}
                  {canInlineDecide && (
                    <>
                      <Button
                        size="sm"
                        variant="cyan"
                        disabled={isBusy}
                        onClick={() =>
                          approveAction.mutate({
                            actionId: activeApprovalId,
                            payloadVersion: activeApproval?.payloadVersion,
                            payloadHash: activeApproval?.payloadHash,
                          })
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {approveAction.isPending ? 'Opening PR...' : 'Approve & Open PR'}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={isBusy}
                        onClick={() => rejectAction.mutate(activeApprovalId)}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                      <Link
                        to="/approvals"
                        className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5"
                      >
                        AI Approvals
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </>
                  )}
                  {(activeSession.status === 'planned' ||
                    activeSession.status === 'policy_blocked') && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isBusy}
                      onClick={() => cancelSession.mutate(activeSession._id)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>

              {/* SOC 2 CC6.8 Policy Gate Card */}
              {activePolicy && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                    activePolicy.passed
                      ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-medium">
                      {activePolicy.passed ? (
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                      )}
                      SOC 2 CC6.8 Policy Gate: {activePolicy.passed ? 'Passed' : 'Blocked'}
                    </span>
                    <span className="font-mono text-[10px] opacity-80">
                      sha256:{String(activePolicy.sha256Digest || '').slice(0, 12)} •{' '}
                      {activePolicy.filesWithContent}/{activePolicy.checkedFiles} files with code
                    </span>
                  </div>
                  {(activePolicy.blockers || []).length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px]">
                      {activePolicy.blockers.map((b, idx) => (
                        <li key={idx}>{b.message}</li>
                      ))}
                    </ul>
                  )}
                  {(activePolicy.warnings || []).length > 0 && (
                    <ul className="mt-2 space-y-1 text-[11px] text-amber-300">
                      {activePolicy.warnings.map((w, idx) => (
                        <li key={idx} className="flex items-center gap-1.5">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          {w.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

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
                    Proposed File Edits ({activeSession.proposedEdits.length})
                  </p>
                  <div className="space-y-2">
                    {activeSession.proposedEdits.map((edit, i) => (
                      <ProposedEditCard key={`${edit.filePath}-${i}`} edit={edit} />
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
                      <span className="mx-3 truncate max-w-sm text-slate-400">
                        {step.resultSummary}
                      </span>
                      <Badge className="font-mono text-[10px]">{step.status}</Badge>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-300">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                {status?.sandboxNote ||
                  'SOC 2 CC6.1/CC6.8/CC8.1: zero host credentials, secret-scanned edits, and payload-hashed HITL draft PRs.'}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
