import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bot, CheckCircle2, CircleDashed, Cpu, Database, Lock, Sparkles, X } from 'lucide-react';
import { api } from '@/lib/api';
import type { ReadinessDTO } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { Badge } from '@/components/ui/primitives';

const PLANNED_AGENTS = [
  { name: 'Engineering Manager', scope: 'Sprint health, delivery risk, capacity' },
  { name: 'Developer', scope: 'Task breakdown, implementation specs' },
  { name: 'Code Review', scope: 'PR diff analysis & correctness checks' },
  { name: 'QA', scope: 'Test matrices & regression risk' },
  { name: 'DevOps', scope: 'CI/CD diagnostics & release readiness' },
  { name: 'SRE', scope: 'Incident triage, RCA & postmortems' },
  { name: 'Security', scope: 'Vulnerability, secret & RBAC audits' },
  { name: 'Documentation', scope: 'RFCs, changelogs & Company Brain' },
];

export function JarvisDrawer() {
  const open = useAuthStore((s) => s.jarvisOpen);
  const setOpen = useAuthStore((s) => s.setJarvisOpen);

  const { data: readiness } = useQuery({
    queryKey: ['api-readiness'],
    queryFn: () => api.get<ReadinessDTO>('/ready'),
    enabled: open,
    retry: false,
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
            className="glass-panel relative z-10 flex h-full w-full max-w-md flex-col border-l border-accent-cyan/20 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-cyan/15 text-accent-cyan border border-accent-cyan/30 shadow-glow">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">JARVIS Command Center</h2>
                  <p className="text-[11px] text-slate-400">Multi-Agent Orchestration & HITL</p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="rounded-xl border border-accent-cyan/25 bg-accent-cyan/5 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-accent-cyan">
                  <Cpu className="h-3.5 w-3.5" />
                  Live Readiness Telemetry
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Direct check against <code className="font-mono text-slate-300">/ready</code> on{' '}
                  <code className="font-mono text-slate-300">apps/api</code>.
                </p>
                <div className="mt-3 space-y-2 text-xs">
                  <StatusRow
                    icon={<Database className="h-3.5 w-3.5" />}
                    label="MongoDB Atlas"
                    ok={readiness?.checks.mongodb === 'up'}
                  />
                  <StatusRow
                    icon={<Bot className="h-3.5 w-3.5" />}
                    label="Gemini API Key"
                    ok={Boolean(readiness?.checks.geminiConfigured)}
                  />
                  <StatusRow
                    icon={<Lock className="h-3.5 w-3.5" />}
                    label="GitHub App Credentials"
                    ok={Boolean(readiness?.checks.githubAppConfigured)}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border-subtle bg-surface/80 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-200">
                    LangGraph Agent Roster (Phase 4–5)
                  </h3>
                  <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-300">
                    Scheduled
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400 leading-relaxed">
                  Agent execution, Company Brain RAG (Atlas Vector Search), and human-approved
                  action cards wire into this drawer in Phases 4 & 5. Consequential writes will
                  always pause for explicit human approval in <code className="font-mono">apps/api</code>.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2">
                  {PLANNED_AGENTS.map((a) => (
                    <div
                      key={a.name}
                      className="flex items-center justify-between rounded-lg border border-border-subtle bg-canvas/60 px-3 py-2"
                    >
                      <div>
                        <p className="text-xs font-medium text-slate-200">{a.name} Agent</p>
                        <p className="text-[11px] text-slate-500">{a.scope}</p>
                      </div>
                      <CircleDashed className="h-3.5 w-3.5 text-slate-600" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

function StatusRow({ icon, label, ok }: { icon: React.ReactNode; label: string; ok: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-canvas/60 px-3 py-2 border border-border-subtle">
      <span className="flex items-center gap-2 text-slate-300">
        {icon}
        {label}
      </span>
      <span className={`inline-flex items-center gap-1 font-mono text-[11px] ${ok ? 'text-emerald-400' : 'text-slate-500'}`}>
        {ok ? <CheckCircle2 className="h-3 w-3" /> : <CircleDashed className="h-3 w-3" />}
        {ok ? 'configured' : 'pending'}
      </span>
    </div>
  );
}
