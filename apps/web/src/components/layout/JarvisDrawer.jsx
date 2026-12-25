import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import {
  Bot,
  Check,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { Badge, Button, Select, Textarea } from '@/components/ui/primitives';
import { VoiceCommandButton } from '@/components/layout/VoiceCommandButton.jsx';

const AGENT_OPTIONS = [
  { id: '', label: 'Auto (Supervisor Router)' },
  { id: 'engineering_manager', label: 'Engineering Manager' },
  { id: 'developer', label: 'Developer' },
  { id: 'code_review', label: 'Code Review' },
  { id: 'qa', label: 'QA' },
  { id: 'devops', label: 'DevOps' },
  { id: 'sre', label: 'SRE' },
  { id: 'security', label: 'Security' },
  { id: 'documentation', label: 'Documentation' },
];

export function JarvisDrawer() {
  const open = useAuthStore((s) => s.jarvisOpen);
  const setOpen = useAuthStore((s) => s.setJarvisOpen);
  const activeProjectId = useAuthStore((s) => s.activeProjectId);
  const queryClient = useQueryClient();

  const [prompt, setPrompt] = useState('');
  const [requestedAgent, setRequestedAgent] = useState('');
  const [llmProvider, setLlmProvider] = useState('gemini');
  const [error, setError] = useState(null);
  const [latestResult, setLatestResult] = useState(null);
  const [actionStates, setActionStates] = useState({});

  const runMutation = useMutation({
    mutationFn: () =>
      api.post('/api/v1/ai/run', {
        prompt,
        requestedAgent: requestedAgent || null,
        llmProvider,
        projectId: activeProjectId || null,
      }),
    onSuccess: (res) => {
      setError(null);
      setLatestResult(res.data);
      setPrompt('');
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Unable to reach AI Service');
    },
  });

  const decideAction = useMutation({
    mutationFn: ({ id, decision }) => api.post(`/api/v1/ai/actions/${id}/${decision}`, {}),
    onSuccess: (res, vars) => {
      setActionStates((prev) => ({ ...prev, [vars.id]: res.data.status }));
      void queryClient.invalidateQueries({ queryKey: ['ai'] });
      void queryClient.invalidateQueries({ queryKey: ['work-items'] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Action decision failed');
    },
  });

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
            className="glass-panel relative z-10 flex h-full w-full max-w-lg flex-col border-l border-accent-cyan/20 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-cyan/15 text-accent-cyan border border-accent-cyan/30 shadow-glow">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">JARVIS Command Center</h2>
                  <p className="text-[11px] text-slate-400">
                    LangGraph Multi-Agent Orchestrator • HITL Enforced
                  </p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </div>
              )}

              {latestResult ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan">
                      <Bot className="h-3 w-3" />
                      {latestResult.run.agentTitle || latestResult.run.selectedAgent}
                    </Badge>
                    {latestResult.run.provider && (
                      <Badge className="font-mono text-[10px]">
                        {latestResult.run.provider} / {latestResult.run.model}
                      </Badge>
                    )}
                  </div>

                  {/* Routing Trace */}
                  <div className="flex flex-wrap gap-1.5">
                    {(latestResult.run.events || []).map((ev, i) => (
                      <span
                        key={i}
                        className="rounded border border-border-subtle bg-canvas/70 px-2 py-0.5 font-mono text-[10px] text-slate-400"
                      >
                        {ev.node}:{ev.status}
                      </span>
                    ))}
                  </div>

                  <div className="rounded-xl border border-border-subtle bg-surface/90 p-4 text-xs leading-relaxed text-slate-100 prose prose-invert prose-xs max-w-none">
                    <ReactMarkdown>{latestResult.run.response}</ReactMarkdown>
                  </div>

                  {/* Inline HITL Approval Cards */}
                  {(latestResult.proposedActions || []).map((act) => {
                    const currentStatus = actionStates[act._id] || act.status;
                    return (
                      <div
                        key={act._id}
                        className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                            <ShieldAlert className="h-4 w-4 shrink-0" />
                            <span>{act.title}</span>
                          </div>
                          <Badge className="font-mono text-[10px] uppercase border-amber-500/30 text-amber-200">
                            {act.riskLevel}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-slate-400">{act.rationale}</p>
                        {currentStatus === 'pending_approval' ? (
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              className="bg-emerald-600 hover:bg-emerald-500 text-white"
                              onClick={() => decideAction.mutate({ id: act._id, decision: 'approve' })}
                              disabled={decideAction.isPending}
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve & Execute
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => decideAction.mutate({ id: act._id, decision: 'reject' })}
                              disabled={decideAction.isPending}
                            >
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <Badge className="font-mono text-[10px] uppercase">
                            status: {currentStatus}
                          </Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border-subtle bg-canvas/40 p-6 text-center">
                  <Sparkles className="mx-auto mb-2 h-6 w-6 text-accent-cyan/70" />
                  <p className="text-xs font-medium text-slate-200">
                    Dispatch any engineering, SRE, QA, security, or PR request.
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Try: &ldquo;Create task to harden webhook rate limiting&rdquo; to see the human-approval gate in action.
                  </p>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (prompt.trim()) runMutation.mutate();
              }}
              className="border-t border-border-subtle bg-surface/80 p-4 space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={requestedAgent}
                  onChange={(e) => setRequestedAgent(e.target.value)}
                  className="text-xs"
                >
                  {AGENT_OPTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </Select>
                <Select
                  value={llmProvider}
                  onChange={(e) => setLlmProvider(e.target.value)}
                  className="text-xs"
                >
                  <option value="gemini">Gemini</option>
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="ollama">Ollama (Local)</option>
                </Select>
              </div>
              <Textarea
                className="min-h-[76px]"
                placeholder="Ask JARVIS to triage an incident, review a PR, plan a sprint, or propose an action..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <Button type="submit" variant="cyan" className="flex-1" disabled={runMutation.isPending}>
                  <Send className="h-3.5 w-3.5" />
                  {runMutation.isPending ? 'Orchestrating agents...' : 'Run Agent'}
                </Button>
                <VoiceCommandButton onTranscript={(text) => setPrompt((p) => (p ? `${p} ${text}` : text))} />
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
