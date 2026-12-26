import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitBranch,
  GitPullRequest,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Button, Select, Textarea } from '@/components/ui/primitives';

const STATUS_DOT = {
  planned: 'bg-core-cyan',
  running: 'bg-core-ice animate-pulse',
  policy_blocked: 'bg-core-red',
  awaiting_approval: 'bg-core-amber animate-pulse',
  pr_opened: 'bg-core-mint',
  completed: 'bg-core-mint',
  rejected: 'bg-ink-muted',
  failed: 'bg-core-red',
};

const STATUS_TEXT = {
  planned: 'text-core-cyan border-core-cyan/40 bg-core-cyan/10',
  running: 'text-core-ice border-core-ice/40 bg-core-ice/10',
  policy_blocked: 'text-core-red border-core-red/45 bg-core-red/10',
  awaiting_approval: 'text-core-amber border-core-amber/45 bg-core-amber/10',
  pr_opened: 'text-core-mint border-core-mint/45 bg-core-mint/10',
  completed: 'text-core-mint border-core-mint/40 bg-core-mint/10',
  rejected: 'text-ink-secondary border-line-subtle bg-void',
  failed: 'text-core-red border-core-red/40 bg-core-red/10',
};

const LANG_DOT = {
  html: 'bg-orange-400',
  css: 'bg-sky-400',
  javascript: 'bg-yellow-300',
  js: 'bg-yellow-300',
  jsx: 'bg-cyan-300',
  python: 'bg-emerald-400',
  json: 'bg-amber-300',
  markdown: 'bg-slate-300',
  md: 'bg-slate-300',
};

function inferLang(edit) {
  if (edit?.language && edit.language !== 'text') return String(edit.language).toLowerCase();
  const ext = String(edit?.filePath || '').split('.').pop()?.toLowerCase();
  if (ext === 'js' || ext === 'mjs') return 'javascript';
  if (ext === 'md') return 'markdown';
  return ext || 'text';
}

export function CoderWorkspacePage() {
  const queryClient = useQueryClient();
  const [repoFullName, setRepoFullName] = useState('');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [llmProvider, setLlmProvider] = useState('gemini');
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [activeFilePath, setActiveFilePath] = useState(null);
  const [bottomTab, setBottomTab] = useState('trace');
  const [bottomOpen, setBottomOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const [branchCopied, setBranchCopied] = useState(false);
  const [shaCopied, setShaCopied] = useState(false);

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
  const edits = useMemo(() => activeSession?.proposedEdits ?? [], [activeSession]);
  const activeEdit =
    edits.find((e) => e.filePath === activeFilePath) || edits[0] || null;

  useEffect(() => {
    if (edits.length > 0 && !edits.some((e) => e.filePath === activeFilePath)) {
      setActiveFilePath(edits[0].filePath);
    } else if (edits.length === 0) {
      setActiveFilePath(null);
    }
  }, [activeSession?._id, edits, activeFilePath]);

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
      setBottomTab('trace');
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
        note: 'Approved from Autonomous Developer Workforce IDE',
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
        note: 'Rejected from Dev Workforce IDE for revision',
      }),
    onSuccess: () => {
      setError(null);
      refreshAll();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to reject action'),
  });

  const cancelSession = useMutation({
    mutationFn: (id) =>
      api.post(`/api/v1/coder/sessions/${id}/cancel`, { note: 'Cancelled from Dev Workforce IDE' }),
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

  const codeContent = activeEdit?.content ? String(activeEdit.content) : '';
  const codeLines = codeContent ? codeContent.split('\n') : [];
  const activeLang = activeEdit ? inferLang(activeEdit) : 'text';

  const copyText = async (text, setter) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
      setter(true);
      setTimeout(() => setter(false), 1400);
    } catch {
      // clipboard unavailable
    }
  };

  const handleCopy = () => copyText(codeContent, setCopied);

  return (
    <div className="-m-4 sm:-m-6 flex h-[calc(100vh-3rem)] flex-col overflow-hidden bg-[#04070C] text-ink-primary">
      {/* 1. IDE Top Workbench Bar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line-subtle bg-[#060B13] px-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-core-cyan">
            <Sparkles className="h-3 w-3" />
            Workforce IDE
          </span>
          <span className="h-3.5 w-px bg-line-subtle" />
          {activeSession ? (
            <>
              <span className="hidden md:inline-flex items-center gap-1 truncate font-mono text-[11px] text-ink-primary">
                <FolderGit2 className="h-3 w-3 text-core-ice" />
                {activeSession.repoFullName}
              </span>
              <button
                type="button"
                onClick={() => void copyText(activeSession.branchName, setBranchCopied)}
                title="Copy branch name"
                className="hidden sm:inline-flex items-center gap-1.5 truncate rounded-full border border-line-subtle bg-surface-elevated px-2.5 py-0.5 font-mono text-[10px] text-ink-secondary shadow-specular hover:border-line-strong hover:text-ink-primary transition-colors"
              >
                {branchCopied ? (
                  <Check className="h-2.5 w-2.5 text-accent-emerald" />
                ) : (
                  <GitBranch className="h-2.5 w-2.5 text-accent-cyan" />
                )}
                {activeSession.branchName}
              </button>
              <span
                className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider ${
                  STATUS_TEXT[activeSession.status] || ''
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[activeSession.status] || 'bg-ink-muted'}`} />
                {activeSession.status.replace(/_/g, ' ')}
              </span>
              {activeSession.pullRequestUrl && (
                <a
                  href={activeSession.pullRequestUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 border border-core-mint/45 bg-core-mint/10 px-2 py-0.5 font-mono text-[10px] text-core-mint hover:bg-core-mint/20"
                >
                  <GitPullRequest className="h-3 w-3" />
                  PR #{activeSession.pullRequestNumber}
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </>
          ) : (
            <span className="font-mono text-[10px] text-ink-muted">No session open</span>
          )}
        </div>

        {/* Actionable HITL Toolbar */}
        <div className="flex shrink-0 items-center gap-1.5">
          {activeSession?.status === 'planned' && (
            <Button
              size="sm"
              variant="cyan"
              onClick={() => requestPr.mutate(activeSession._id)}
              disabled={isBusy}
            >
              <GitPullRequest className="h-3 w-3" />
              {requestPr.isPending ? 'Requesting...' : 'Request Draft PR'}
            </Button>
          )}
          {canRetryPr && (
            <Button
              size="sm"
              variant="cyan"
              onClick={() => requestPr.mutate(activeSession._id)}
              disabled={isBusy}
            >
              <GitPullRequest className="h-3 w-3" />
              {requestPr.isPending ? 'Retrying...' : 'Retry Draft PR'}
            </Button>
          )}
          {canInlineDecide && (
            <>
              <Button
                size="sm"
                variant="primary"
                disabled={isBusy}
                onClick={() =>
                  approveAction.mutate({
                    actionId: activeApprovalId,
                    payloadVersion: activeApproval?.payloadVersion,
                    payloadHash: activeApproval?.payloadHash,
                  })
                }
              >
                <CheckCircle2 className="h-3 w-3" />
                {approveAction.isPending ? 'Opening...' : 'Approve & Open PR'}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={isBusy}
                onClick={() => rejectAction.mutate(activeApprovalId)}
              >
                <XCircle className="h-3 w-3" />
                Reject
              </Button>
              <Link
                to="/approvals"
                className="hidden xl:inline-flex items-center gap-1 border border-line-subtle bg-void px-2 py-1 font-mono text-[10px] text-ink-secondary hover:text-core-ice"
              >
                Approvals <ExternalLink className="h-2.5 w-2.5" />
              </Link>
            </>
          )}
          {(activeSession?.status === 'planned' || activeSession?.status === 'policy_blocked') && (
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

      {/* 2. Three-Pane IDE Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT PANE — Explorer (Files + Sessions) */}
        <aside className="hidden md:flex w-60 lg:w-64 shrink-0 flex-col border-r border-line-subtle bg-[#070C14]">
          {/* Active Session Files Tree */}
          <div className="border-b border-line-subtle">
            <div className="flex h-7 items-center justify-between px-3">
              <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-ink-secondary">
                Explorer ({edits.length})
              </span>
              {activePolicy && (
                <span
                  className={`font-mono text-[9px] ${
                    activePolicy.passed ? 'text-core-mint' : 'text-core-red'
                  }`}
                >
                  {activePolicy.passed ? 'SOC2 OK' : 'BLOCKED'}
                </span>
              )}
            </div>
            <div className="max-h-48 overflow-y-auto pb-1.5">
              {edits.length === 0 ? (
                <p className="px-3 py-2 font-mono text-[10px] text-ink-muted">
                  No proposed files yet.
                </p>
              ) : (
                edits.map((edit) => {
                  const isActive = activeEdit?.filePath === edit.filePath;
                  const lang = inferLang(edit);
                  return (
                    <button
                      key={edit.filePath}
                      type="button"
                      onClick={() => setActiveFilePath(edit.filePath)}
                      className={`flex w-full items-center gap-2 px-3 py-1 text-left font-mono text-[11px] transition-colors ${
                        isActive
                          ? 'bg-core-cyan/12 text-core-ice border-l-2 border-core-cyan'
                          : 'border-l-2 border-transparent text-ink-secondary hover:bg-white/[0.03] hover:text-ink-primary'
                      }`}
                    >
                      <span className={`h-2 w-2 shrink-0 rounded-full ${LANG_DOT[lang] || 'bg-slate-400'}`} />
                      <span className="truncate flex-1">{edit.filePath}</span>
                      <span className="text-[9px] uppercase text-ink-muted">
                        {edit.action === 'create' ? 'U' : 'M'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Sessions History List */}
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex h-7 shrink-0 items-center justify-between px-3">
              <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-ink-secondary">
                Agent Sessions ({sessions.length})
              </span>
            </div>
            <div className="flex-1 overflow-y-auto">
              {sessions.map((s) => {
                const isSelected = activeSession?._id === s._id;
                return (
                  <button
                    key={s._id}
                    type="button"
                    onClick={() => setSelectedId(s._id)}
                    className={`w-full border-b border-line-subtle/60 px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'bg-core-cyan/[0.08] border-l-2 border-l-core-cyan'
                        : 'border-l-2 border-l-transparent hover:bg-white/[0.025]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[s.status] || 'bg-ink-muted'}`} />
                        <span className="truncate font-mono text-[9px] text-core-cyan">
                          {String(s.repoFullName || '').split('/').pop()}
                        </span>
                      </span>
                      {s.pullRequestNumber ? (
                        <span className="font-mono text-[9px] text-core-mint">
                          #{s.pullRequestNumber}
                        </span>
                      ) : (
                        <span className="font-mono text-[9px] text-ink-muted">
                          {formatRelativeTime(s.createdAt)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-ink-primary">
                      {s.taskPrompt}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* CENTER PANE — Code Editor + Integrated Terminal Dock */}
        <section className="flex min-w-0 flex-1 flex-col bg-[#05080D]">
          {/* Editor Tabs */}
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-line-subtle bg-[#070C14]">
            <div className="flex h-full min-w-0 overflow-x-auto">
              {edits.length === 0 ? (
                <div className="flex items-center gap-2 px-3 font-mono text-[11px] text-ink-muted">
                  <FileCode2 className="h-3.5 w-3.5" />
                  Welcome — Launch an agent session on the right
                </div>
              ) : (
                edits.map((edit) => {
                  const isActive = activeEdit?.filePath === edit.filePath;
                  const lang = inferLang(edit);
                  return (
                    <button
                      key={edit.filePath}
                      type="button"
                      onClick={() => setActiveFilePath(edit.filePath)}
                      className={`relative flex h-full shrink-0 items-center gap-2 border-r border-line-subtle px-3 font-mono text-[11px] transition-colors ${
                        isActive
                          ? 'bg-[#09090B] text-ink-primary'
                          : 'bg-[#0F1014] text-ink-secondary hover:bg-surface-elevated hover:text-ink-primary'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${LANG_DOT[lang] || 'bg-slate-400'}`} />
                      {edit.filePath}
                      <span className="text-[9px] text-ink-muted">{edit.action}</span>
                      {isActive && (
                        <motion.span
                          layoutId="editor-tab"
                          transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                          className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-accent-cyan to-accent-indigo"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
            {codeContent && (
              <div className="flex shrink-0 items-center gap-2 px-3">
                <span className="font-mono text-[10px] text-ink-muted">
                  {codeLines.length} lines
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  title="Copy file content"
                  className="inline-flex items-center gap-1 border border-line-subtle bg-void px-2 py-0.5 font-mono text-[10px] text-ink-secondary hover:border-core-cyan/45 hover:text-core-ice"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-core-mint" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Code Viewport with Line Numbers */}
          <div className="relative min-h-0 flex-1 overflow-auto bg-[#05080D]">
            {activeEdit && codeContent ? (
              <div className="min-w-max py-2 font-mono text-[12px] leading-6">
                {activeEdit.description && (
                  <div className="mb-2 border-b border-line-subtle/60 bg-core-cyan/[0.04] px-4 py-1.5 text-[11px] text-ink-secondary">
                    <span className="text-core-cyan">// </span>
                    {activeEdit.description}
                  </div>
                )}
                {codeLines.map((line, i) => (
                  <div
                    key={i}
                    className="flex px-2 hover:bg-core-cyan/[0.04]"
                  >
                    <span className="w-12 shrink-0 select-none pr-4 text-right text-[11px] text-ink-muted">
                      {i + 1}
                    </span>
                    <pre className="m-0 whitespace-pre text-ink-primary">{line || ' '}</pre>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center tech-grid">
                <div className="mb-3 flex h-12 w-12 items-center justify-center border border-core-cyan/35 bg-core-cyan/10 text-core-cyan">
                  <FileCode2 className="h-6 w-6" />
                </div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-core-cyan">
                  {activeEdit ? 'PLANNER-ONLY SESSION' : 'OPSPILOT WORKFORCE IDE'}
                </p>
                <p className="mt-1.5 max-w-md text-xs text-ink-secondary">
                  {activeEdit
                    ? `No generated file source attached for ${activeEdit.filePath}. Launch a new agent run in the right composer to generate reviewable code.`
                    : 'Select a repository and describe your task in the Agent Composer on the right to generate code, pass SOC 2 checks, and open a Draft PR.'}
                </p>
              </div>
            )}
          </div>

          {/* Bottom Integrated Terminal / Trace / Policy / Plan Dock */}
          <div className="shrink-0 border-t border-line-subtle bg-[#070C14]">
            <div className="flex h-8 items-center justify-between px-3">
              <div className="flex items-center gap-4">
                {[
                  { id: 'trace', label: `Terminal / Trace (${activeSession?.toolSteps?.length ?? 0})`, icon: Terminal },
                  { id: 'plan', label: `Plan (${activeSession?.plan?.length ?? 0})`, icon: Sparkles },
                  { id: 'policy', label: 'SOC 2 Policy', icon: ShieldCheck },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setBottomTab(id);
                      setBottomOpen(true);
                    }}
                    className={`flex h-8 items-center gap-1.5 border-b-2 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
                      bottomTab === id && bottomOpen
                        ? 'border-core-cyan text-core-ice'
                        : 'border-transparent text-ink-muted hover:text-ink-secondary'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setBottomOpen((o) => !o)}
                className="text-ink-muted hover:text-ink-primary"
                title="Toggle bottom panel"
              >
                {bottomOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
            </div>

            {bottomOpen && (
              <div className="h-44 overflow-y-auto border-t border-line-subtle/70 bg-[#04070C] px-4 py-2.5 font-mono text-[11px]">
                {!activeSession ? (
                  <p className="text-ink-muted">No active session trace.</p>
                ) : bottomTab === 'trace' ? (
                  <div className="space-y-1.5">
                    {(activeSession.toolSteps || []).map((step, i) => (
                      <div key={i} className="flex items-start gap-2.5">
                        <span
                          className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                            step.status === 'ok'
                              ? 'bg-core-mint'
                              : step.status === 'approval_required'
                                ? 'bg-core-amber'
                                : 'bg-core-red'
                          }`}
                        />
                        <span className="w-40 shrink-0 text-core-cyan">{step.tool}</span>
                        <span className="flex-1 text-ink-secondary">{step.resultSummary}</span>
                        <span className="shrink-0 text-[9px] uppercase text-ink-muted">
                          {step.status}
                        </span>
                      </div>
                    ))}
                    {activeError && (
                      <div className="mt-2 border border-core-red/40 bg-core-red/10 px-3 py-1.5 text-core-red">
                        [ERROR] {activeError}
                      </div>
                    )}
                  </div>
                ) : bottomTab === 'plan' ? (
                  <div className="space-y-2">
                    <p className="text-ink-secondary">{activeSession.summary}</p>
                    <ol className="list-decimal space-y-1 pl-5 text-ink-primary">
                      {(activeSession.plan || []).map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                ) : activePolicy ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          activePolicy.passed ? 'text-core-mint' : 'text-core-red'
                        }`}
                      >
                        {activePolicy.passed ? (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        SOC 2 CC6.8: {activePolicy.passed ? 'PASSED' : 'BLOCKED'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(activePolicy.sha256Digest, setShaCopied)}
                        title="Copy full SHA-256 digest"
                        className="inline-flex items-center gap-1 rounded-full border border-line-subtle bg-surface-elevated px-2 py-0.5 text-[10px] tabular-nums text-ink-secondary hover:border-line-strong hover:text-ink-primary transition-colors"
                      >
                        {shaCopied ? (
                          <Check className="h-2.5 w-2.5 text-accent-emerald" />
                        ) : (
                          <Copy className="h-2.5 w-2.5" />
                        )}
                        sha256:{String(activePolicy.sha256Digest || '').slice(0, 14)}
                      </button>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full bg-accent-emerald transition-all duration-300"
                            style={{
                              width: `${Math.min(100, Math.round(((activePolicy.filesWithContent || 0) / Math.max(activePolicy.checkedFiles || 1, 1)) * 100))}%`,
                            }}
                          />
                        </div>
                        <span className="tabular-nums text-[10px] text-ink-muted">
                          {activePolicy.filesWithContent}/{activePolicy.checkedFiles} files with code
                        </span>
                      </div>
                    </div>
                    {(activePolicy.blockers || []).map((b, i) => (
                      <p key={i} className="text-core-red">
                        [BLOCKER] {b.message}
                      </p>
                    ))}
                    {(activePolicy.warnings || []).map((w, i) => (
                      <p key={i} className="flex items-center gap-1.5 text-core-amber">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        {w.message}
                      </p>
                    ))}
                    <p className="text-[10px] text-ink-muted">
                      {status?.sandboxNote ||
                        'SOC 2 CC6.1/CC6.8/CC8.1: zero host credentials, secret-scanned edits, payload-hashed HITL draft PRs.'}
                    </p>
                  </div>
                ) : (
                  <p className="text-ink-muted">No policy scan recorded for this session.</p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE — Agent Composer (Cursor / Antigravity style) */}
        <aside className="flex w-72 xl:w-80 shrink-0 flex-col border-l border-line-subtle bg-[#070C14]">
          <div className="flex h-9 items-center justify-between border-b border-line-subtle px-3">
            <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-core-cyan">
              Agent Composer
            </span>
            <span className="font-mono text-[9px] text-ink-muted">
              {status?.allowedTools?.length ?? 12} tools
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              createSession.mutate();
            }}
            className="flex flex-col gap-3 border-b border-line-subtle p-3"
          >
            <div>
              <label htmlFor="coder-repo" className="mb-1 block font-mono text-[9px] uppercase tracking-[0.14em] text-ink-muted">
                Target Repository
              </label>
              <Select
                id="coder-repo"
                name="repoFullName"
                value={repoFullName || repos[0]?.fullName || ''}
                onChange={(e) => setRepoFullName(e.target.value)}
              >
                {repos.length > 0 ? (
                  repos.map((r) => (
                    <option key={r._id} value={r.fullName}>
                      {r.fullName}
                    </option>
                  ))
                ) : (
                  <option value="">No synced repos</option>
                )}
              </Select>
            </div>

            <div>
              <label htmlFor="coder-provider" className="mb-1 block font-mono text-[9px] uppercase tracking-[0.14em] text-ink-muted">
                Model Provider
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

            <div>
              <label htmlFor="coder-prompt" className="mb-1 block font-mono text-[9px] uppercase tracking-[0.14em] text-ink-muted">
                Engineering Directive
              </label>
              <Textarea
                id="coder-prompt"
                name="taskPrompt"
                required
                className="min-h-[116px] font-mono text-[11px]"
                placeholder="Describe the feature, fix, or refactor to generate..."
                value={taskPrompt}
                onChange={(e) => setTaskPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && taskPrompt.trim()) {
                    e.preventDefault();
                    createSession.mutate();
                  }
                }}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={createSession.isPending}
            >
              <Play className="h-3.5 w-3.5" />
              {createSession.isPending ? 'Generating Code...' : 'Launch Agent Run'}
            </Button>

            {error && (
              <div className="border border-core-red/40 bg-core-red/10 px-2.5 py-2 font-mono text-[10px] text-core-red">
                {error}
              </div>
            )}
          </form>

          {/* Active Session Context Card */}
          {activeSession && (
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-muted">
                  Active Task
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-primary">
                  {activeSession.taskPrompt}
                </p>
              </div>
              {activeSession.summary && (
                <div>
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-muted">
                    Agent Summary
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">
                    {activeSession.summary}
                  </p>
                </div>
              )}
              <dl className="space-y-1.5 border-t border-line-subtle pt-3 font-mono text-[10px]">
                <div className="flex justify-between">
                  <dt className="text-ink-muted">Model</dt>
                  <dd className="text-core-ice">{activeSession.model || defaultModels.gemini}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-muted">Files</dt>
                  <dd className="text-ink-primary">{edits.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-muted">Policy</dt>
                  <dd className={activePolicy?.passed ? 'text-core-mint' : 'text-core-amber'}>
                    {activePolicy ? (activePolicy.passed ? 'PASSED' : 'BLOCKED') : 'LEGACY'}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </aside>
      </div>

      {/* 3. IDE Bottom Status Bar */}
      <footer className="flex h-6 shrink-0 items-center justify-between border-t border-line-subtle bg-[#04070B] px-3 font-mono text-[10px] text-ink-muted">
        <div className="flex items-center gap-3 truncate">
          <span className="inline-flex items-center gap-1 text-core-cyan">
            <GitBranch className="h-2.5 w-2.5" />
            {activeSession?.branchName || 'detached'}
          </span>
          <span
            className="hidden sm:inline-flex items-center gap-1 text-core-mint"
            title={status?.sandboxNote || ''}
          >
            <ShieldCheck className="h-2.5 w-2.5" />
            {status?.dockerSandboxAvailable ? 'Docker Sandbox' : 'SOC 2 Policy Gate'}
          </span>
          <span className="hidden md:inline-flex items-center gap-1">
            <Lock className="h-2.5 w-2.5" />
            {status?.allowedTools?.length ?? 12} tools
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span>{activeLang.toUpperCase()}</span>
          <span>UTF-8</span>
          <span className="text-ink-secondary">{activeSession?.model || defaultModels.gemini}</span>
        </div>
      </footer>
    </div>
  );
}
