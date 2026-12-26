import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Code2,
  GitPullRequest,
  Mic,
  Send,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { formatRelativeTime, STATUS_META } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '@/features/jarvis/JarvisStore.js';
import { useJarvisStream } from '@/features/jarvis/hooks/useJarvisStream.js';
import { CrystalCard } from '@/components/crystal/CrystalCard.jsx';
import {
  JarvisIntelligenceCore,
  resolveCoreState,
} from '@/components/jarvis/JarvisIntelligenceCore.jsx';
import { TelemetryGauge } from '@/components/visualization/TelemetryGauge.jsx';

const STAGE_GRADIENTS = {
  backlog: 'url(#crystalBarMuted)',
  todo: 'url(#crystalBarCyan)',
  in_progress: 'url(#crystalBarIce)',
  in_review: 'url(#crystalBarAmber)',
  done: 'url(#crystalBarMint)',
};

export function OverviewPage() {
  const [command, setCommand] = useState('');
  const user = useAuthStore((s) => s.user);
  const org = useAuthStore((s) => s.org);
  const socketStatus = useAuthStore((s) => s.socketStatus);
  const setJarvisOpen = useAuthStore((s) => s.setJarvisOpen);

  const streaming = useJarvisStore((s) => s.streaming);
  const activeStatusText = useJarvisStore((s) => s.activeStatusText);
  const voiceStatus = useJarvisStore((s) => s.voiceStatus);
  const llmProvider = useJarvisStore((s) => s.llmProvider);
  const conversations = useJarvisStore((s) => s.conversations);
  const activeConversationId = useJarvisStore((s) => s.activeConversationId);

  const { send } = useJarvisStream();

  const { data: projectsRes } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get('/api/v1/projects'),
  });
  const { data: sprintsRes } = useQuery({
    queryKey: ['sprints'],
    queryFn: () => api.get('/api/v1/sprints'),
  });
  const { data: itemsRes } = useQuery({
    queryKey: ['work-items'],
    queryFn: () => api.get('/api/v1/work-items'),
  });
  const { data: incidentsRes } = useQuery({
    queryKey: ['incidents'],
    queryFn: () => api.get('/api/v1/ops/incidents'),
    retry: false,
  });
  const { data: approvalsRes } = useQuery({
    queryKey: ['ai', 'actions'],
    queryFn: () => api.get('/api/v1/ai/actions?status=pending_approval'),
    retry: false,
  });
  const { data: auditRes } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => api.get('/api/v1/orgs/audit-logs?limit=8'),
    retry: false,
  });

  const projects = projectsRes?.data ?? [];
  const sprints = sprintsRes?.data ?? [];
  const items = itemsRes?.data ?? [];
  const incidents = incidentsRes?.data ?? [];
  const pendingApprovals = approvalsRes?.data ?? [];
  const auditLogs = auditRes?.data ?? [];

  const activeSprints = sprints.filter((s) => s.status === 'active').length;
  const openBugs = items.filter(
    (i) => i.type === 'bug' && i.status !== 'done' && i.status !== 'cancelled'
  ).length;
  const doneItems = items.filter((i) => i.status === 'done').length;
  const openIncidents = incidents.filter((i) => i.status !== 'resolved').length;

  const statusData = ['backlog', 'todo', 'in_progress', 'in_review', 'done'].map((status) => ({
    name: STATUS_META[status].label,
    count: items.filter((i) => i.status === status).length,
    fill: STAGE_GRADIENTS[status],
  }));

  const coreState = resolveCoreState({
    voiceStatus,
    streaming,
    socketStatus,
    activeStatusText,
  });

  const activeConv = conversations.find((c) => c.id === activeConversationId);
  const recentTransmissions = (activeConv?.messages ?? []).slice(-4).reverse();

  const dispatchCommand = (prompt) => {
    const clean = String(prompt || '').trim();
    if (!clean) return;
    setCommand('');
    setJarvisOpen(true);
    void send(clean);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      className="mx-auto max-w-[1600px] space-y-4"
    >
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* CENTER — Crystal Hero Stage */}
        <section className="xl:col-span-8 flex flex-col gap-4">
          <CrystalCard brackets className="p-5 sm:p-6">
            {/* Clean centered subtle ambient halo anchored strictly behind JarvisIntelligenceCore */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-[43%] h-[280px] w-[280px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-22"
              style={{
                background: 'radial-gradient(circle, rgba(56, 189, 248, 0.5) 0%, rgba(37, 99, 235, 0.12) 48%, transparent 72%)',
                filter: 'blur(38px)',
              }}
            />

            {/* Header Row */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/20 pb-3">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-200">
                  OPSPILOT // JARVIS INTELLIGENCE CORE
                </p>
                <h1 className="mt-1 font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Command Environment — {user?.name?.split(' ')[0] ?? 'Operator'}
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="crystal-pill rounded-full px-3 py-1 font-mono text-[11px] font-medium text-sky-100">
                  ORG: {org?.name ?? 'DEFAULT'}
                </span>
                <span className="crystal-pill rounded-full px-3 py-1 font-mono text-[11px] font-medium text-slate-100">
                  PROVIDER: {String(llmProvider || 'gemini').toUpperCase()}
                </span>
              </div>
            </div>

            {/* Central Holographic Core Orb */}
            <div className="relative z-10 flex flex-col items-center justify-center py-4 sm:py-6">
              <JarvisIntelligenceCore
                state={coreState}
                statusText={activeStatusText}
                size={268}
                onClick={() => setJarvisOpen(true)}
              />

              {/* Crystal Quick Action Chips */}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    dispatchCommand(
                      'JARVIS, inspect my OpsPilot repository, analyze its recent engineering activity, identify potential issues, and prepare a prioritized engineering report'
                    )
                  }
                  className="crystal-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-white"
                >
                  <Terminal className="h-3.5 w-3.5 text-sky-200" />
                  Inspect OpsPilot Repo
                </button>
                <button
                  type="button"
                  onClick={() =>
                    dispatchCommand(
                      'Analyze my active projects, unresolved bugs, sprint progress, and open incidents. Identify three biggest operational risks.'
                    )
                  }
                  className="crystal-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-slate-100"
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                  Analyze Risks
                </button>
                <Link
                  to="/coder"
                  className="crystal-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-slate-100"
                >
                  <Code2 className="h-3.5 w-3.5 text-emerald-300" />
                  Dev Workforce
                </Link>
                <button
                  type="button"
                  onClick={() => setJarvisOpen(true)}
                  className="crystal-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-slate-100"
                >
                  <Mic className="h-3.5 w-3.5 text-sky-200" />
                  Voice / Drawer
                </button>
              </div>
            </div>

            {/* Recessed Unblurred Optical Command Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                dispatchCommand(command);
              }}
              className="relative z-10 mt-1 flex items-center gap-2 rounded-xl border border-sky-400/38 bg-[#020816]/45 px-3.5 py-2 shadow-[inset_0_1px_0_rgba(186,230,253,0.22)] focus-within:border-sky-300/80 focus-within:shadow-[0_0_24px_-8px_rgba(0,229,255,0.55)] transition-all"
            >
              <span className="font-mono text-[11px] tracking-widest text-sky-300">&gt;_</span>
              <label htmlFor="core-command-input" className="sr-only">
                Transmit instruction to JARVIS
              </label>
              <input
                id="core-command-input"
                type="text"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="Transmit directive to JARVIS (e.g. inspect repo, launch session)..."
                className="flex-1 bg-transparent font-mono text-[13px] text-white placeholder:text-slate-300/75 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!command.trim()}
                className="jarvis-btn-glow inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-45"
              >
                <Send className="h-3 w-3" />
                Transmit
              </button>
            </form>
          </CrystalCard>

          {/* 6 Optical Crystal KPI Tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <CrystalKpi label="Projects" value={projects.length} color="#38BDF8" tone="cyan" to="/projects" />
            <CrystalKpi label="Active Sprints" value={activeSprints} color="#7DD3FC" tone="cyan" to="/sprints" />
            <CrystalKpi label="Work Items" value={items.length} color="#34D399" tone="emerald" to="/board" />
            <CrystalKpi
              label="Open Bugs"
              value={openBugs}
              color={openBugs > 0 ? '#FBBF24' : '#34D399'}
              tone={openBugs > 0 ? 'amber' : 'cyan'}
              to="/issues"
            />
            <CrystalKpi
              label="Incidents"
              value={openIncidents}
              color={openIncidents > 0 ? '#FB7185' : '#34D399'}
              tone={openIncidents > 0 ? 'crimson' : 'cyan'}
              to="/incidents"
            />
            <CrystalKpi
              label="Approvals"
              value={pendingApprovals.length}
              color={pendingApprovals.length > 0 ? '#FBBF24' : '#38BDF8'}
              tone={pendingApprovals.length > 0 ? 'amber' : 'cyan'}
              to="/approvals"
            />
          </div>

          {/* Pipeline Chart & Radial Gauges */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <CrystalCard className="p-4 lg:col-span-7">
              <div className="relative z-10 mb-3 flex items-center justify-between border-b border-sky-400/15 pb-2">
                <div>
                  <p className="tech-label">PIPELINE // WORK ITEM DISTRIBUTION</p>
                  <p className="mt-1 text-[12.5px] text-slate-200">
                    Live count across Kanban stages
                  </p>
                </div>
                <Link
                  to="/board"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-sky-200 hover:text-white"
                >
                  Board <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="relative z-10 h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statusData} barSize={28}>
                    <defs>
                      <linearGradient id="crystalBarCyan" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#E0F2FE" stopOpacity={0.95} />
                        <stop offset="18%" stopColor="#38BDF8" stopOpacity={0.85} />
                        <stop offset="100%" stopColor="#0284C7" stopOpacity={0.22} />
                      </linearGradient>
                      <linearGradient id="crystalBarIce" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F0F9FF" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="#2563EB" stopOpacity={0.25} />
                      </linearGradient>
                      <linearGradient id="crystalBarMint" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D1FAE5" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="#10B981" stopOpacity={0.22} />
                      </linearGradient>
                      <linearGradient id="crystalBarAmber" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FEF3C7" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="#F59E0B" stopOpacity={0.22} />
                      </linearGradient>
                      <linearGradient id="crystalBarMuted" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#94A3B8" stopOpacity={0.65} />
                        <stop offset="100%" stopColor="#334155" stopOpacity={0.18} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(56,189,248,0.09)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      stroke="#64748B"
                      tick={{ fill: '#E2E8F0', fontSize: 11.5, fontFamily: 'JetBrains Mono', fontWeight: 500 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#64748B"
                      tick={{ fill: '#E2E8F0', fontSize: 11.5, fontFamily: 'JetBrains Mono', fontWeight: 500 }}
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(56,189,248,0.08)' }}
                      contentStyle={{
                        backgroundColor: 'rgba(4, 10, 24, 0.88)',
                        border: '1px solid rgba(56,189,248,0.38)',
                        borderRadius: 10,
                        fontSize: 11,
                        fontFamily: 'JetBrains Mono',
                        color: '#F8FAFC',
                        backdropFilter: 'blur(12px)',
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {statusData.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CrystalCard>

            <CrystalCard className="p-4 lg:col-span-5">
              <div className="relative z-10 mb-3 border-b border-sky-400/15 pb-2">
                <p className="tech-label">TELEMETRY // RADIAL INSTRUMENTS</p>
                <p className="mt-1 text-[12.5px] text-slate-200">
                  Real-time operational ratios
                </p>
              </div>
              <div className="relative z-10 grid grid-cols-2 gap-3">
                <TelemetryGauge
                  label="Completed"
                  value={doneItems}
                  max={Math.max(items.length, 1)}
                  color="#34D399"
                  sublabel={`of ${items.length} items`}
                />
                <TelemetryGauge
                  label="Approvals"
                  value={pendingApprovals.length}
                  max={Math.max(pendingApprovals.length, 5)}
                  color={pendingApprovals.length > 0 ? '#FBBF24' : '#38BDF8'}
                  sublabel="pending HITL"
                />
              </div>
            </CrystalCard>
          </div>
        </section>

        {/* RIGHT COLUMN — Floating Crystal Context, Feed & Audit Stream */}
        <aside className="xl:col-span-4 flex flex-col gap-4">
          <CrystalCard brackets className="p-4">
            <div className="relative z-10 flex items-center justify-between border-b border-sky-400/15 pb-2">
              <p className="tech-label text-sky-300/85">CONTEXT // ACTIVE STATE</p>
              <Activity className="h-3.5 w-3.5 text-sky-300" />
            </div>
            <dl className="relative z-10 mt-3 space-y-2.5 font-mono text-[12.5px]">
              <div className="flex items-center justify-between">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-200">Core Mode</dt>
                <dd className="font-semibold text-sky-200">{coreState}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-200">Voice Link</dt>
                <dd className="font-semibold uppercase text-white">{voiceStatus}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-200">Socket Bus</dt>
                <dd className={socketStatus === 'connected' ? 'font-semibold text-emerald-300' : 'font-medium text-slate-200'}>
                  {socketStatus}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-200">Pending HITL</dt>
                <dd className={`font-semibold tabular-nums ${pendingApprovals.length > 0 ? 'text-amber-300' : 'text-white'}`}>
                  {pendingApprovals.length}
                </dd>
              </div>
            </dl>
          </CrystalCard>

          {pendingApprovals.length > 0 && (
            <CrystalCard tone="amber" className="p-4">
              <div className="relative z-10 flex items-center justify-between">
                <p className="tech-label text-amber-300">HITL // ACTION REQUIRED</p>
                <Link
                  to="/approvals"
                  className="font-mono text-[10px] uppercase tracking-wider text-amber-200 hover:underline"
                >
                  Review
                </Link>
              </div>
              <div className="relative z-10 mt-2.5 space-y-1.5">
                {pendingApprovals.slice(0, 3).map((act) => (
                  <div
                    key={act._id}
                    className="flex items-center justify-between gap-2 border-t border-amber-300/15 pt-1.5 text-[11px]"
                  >
                    <span className="truncate text-[#F8FAFC]">{act.title}</span>
                    <GitPullRequest className="h-3 w-3 shrink-0 text-amber-300" />
                  </div>
                ))}
              </div>
            </CrystalCard>
          )}

          <CrystalCard className="p-4">
            <div className="relative z-10 flex items-center justify-between border-b border-sky-400/15 pb-2">
              <p className="tech-label text-sky-300/85">FEED // JARVIS TRANSMISSIONS</p>
              <button
                type="button"
                onClick={() => setJarvisOpen(true)}
                className="font-mono text-[10px] uppercase tracking-wider text-sky-300 hover:text-sky-100"
              >
                Open Core
              </button>
            </div>
            {recentTransmissions.length === 0 ? (
              <p className="relative z-10 mt-3 font-mono text-[12px] text-slate-200">
                No active transmissions. Use the command bar or press Cmd/Ctrl+J.
              </p>
            ) : (
              <div className="relative z-10 mt-2 divide-y divide-sky-400/10">
                {recentTransmissions.map((m) => (
                  <div key={m.id} className="py-2 text-[13px]">
                    <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-sky-200">
                      {m.role === 'user' ? 'HUMAN DIRECTIVE' : m.agentTitle || 'JARVIS'}
                    </span>
                    <p className="mt-0.5 line-clamp-2 text-[12.5px] text-slate-100">
                      {String(m.error || m.content || 'Processing...')
                        .replace(/[*_`#]/g, '')
                        .replace(/\s+/g, ' ')
                        .trim()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CrystalCard>

          <CrystalCard className="flex-1 p-4">
            <div className="relative z-10 flex items-center justify-between border-b border-sky-400/15 pb-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                <p className="tech-label text-sky-300/85">AUDIT // LIVE EVENT STREAM</p>
              </div>
              <Link
                to="/audit"
                className="font-mono text-[10px] uppercase tracking-wider text-sky-300 hover:text-sky-100"
              >
                View All
              </Link>
            </div>
            {auditLogs.length === 0 ? (
              <p className="relative z-10 mt-3 font-mono text-[12px] text-slate-200">
                No visible audit events (requires `audit:read` permission).
              </p>
            ) : (
              <div className="relative z-10 mt-2 divide-y divide-sky-400/10">
                {auditLogs.map((log) => (
                  <div
                    key={log._id}
                    className="flex items-center justify-between gap-2 rounded px-1.5 py-2 text-[12.5px] hover:bg-sky-400/[0.06] transition-colors"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300 shadow-[0_0_8px_#38BDF8]" />
                      <span className="truncate font-mono text-[12px] font-medium text-white">
                        {log.action}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-300">
                      {formatRelativeTime(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CrystalCard>
        </aside>
      </div>
    </motion.div>
  );
}

function CrystalKpi({ label, value, color, tone = 'cyan', to }) {
  return (
    <CrystalCard
      as={Link}
      to={to}
      tone={tone}
      className="group flex flex-col justify-between px-3.5 py-3 hover:-translate-y-0.5"
    >
      <span className="relative z-10 font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-200">
        {label}
      </span>
      <span
        className="relative z-10 mt-1.5 font-mono text-3xl font-bold tabular-nums tracking-tight"
        style={{ color, textShadow: `0 0 20px ${color}66` }}
      >
        {value}
      </span>
    </CrystalCard>
  );
}
