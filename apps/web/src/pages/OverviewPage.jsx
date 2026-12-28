import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bug,
  CheckSquare,
  Code2,
  FolderKanban,
  GitPullRequest,
  Layers,
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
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
      className="mx-auto max-w-[1600px] space-y-5"
    >
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Overview hero: live command surface framed by original network artwork. */}
        <section className="xl:col-span-8 flex flex-col gap-5">
          <CrystalCard className="overview-hero rounded-3xl p-0">
            <img
              className="overview-hero-art"
              src="/images/ops-intelligence-network.png"
              alt=""
              aria-hidden="true"
              fetchPriority="high"
            />
            <div aria-hidden="true" className="overview-hero-scrim" />
            <div className="relative z-10 grid min-h-[470px] grid-cols-1 gap-5 p-5 sm:p-7 xl:grid-cols-[minmax(0,1.15fr)_minmax(260px,0.85fr)] xl:gap-2 xl:p-8">
              <div className="flex min-w-0 flex-col items-start justify-center py-2">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/[0.07] px-3 py-1.5 font-mono text-[13px] font-semibold uppercase tracking-[0.14em] text-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.8)]" />
                  Engineering systems live
                </div>
                <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-[#F4F7FB] sm:text-4xl">
                  Welcome back, {user?.name?.split(' ')[0] ?? 'Operator'}.
                </h1>
                <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-[#B5C3D4] sm:text-base">
                  Your engineering operations, delivery signals, and JARVIS command center in one place.
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <span className="rounded-lg border border-white/[0.12] bg-[#0B0F17]/80 px-3 py-1.5 text-[12.5px] font-medium text-[#E2E8F0] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] backdrop-blur-md">
                    {org?.name ?? 'Workspace'}
                  </span>
                  <span className="rounded-lg border border-white/[0.12] bg-[#0B0F17]/80 px-3 py-1.5 font-mono text-[13px] font-medium text-[#B8C6D8] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] backdrop-blur-md">
                    {String(llmProvider || 'gemini').toUpperCase()} PROVIDER
                  </span>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    dispatchCommand(command);
                  }}
                  className="relative mt-6 flex w-full max-w-2xl items-center gap-2 rounded-2xl border border-white/[0.15] bg-[#080C14]/85 p-2 pl-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_38px_-25px_rgba(0,0,0,0.95)] backdrop-blur-xl transition-all focus-within:border-sky-300/55 focus-within:ring-2 focus-within:ring-sky-400/15"
                >
                  <label htmlFor="core-command-input" className="sr-only">Ask JARVIS</label>
                  <Sparkles className="h-4 w-4 shrink-0 text-sky-300" />
                  <input
                    id="core-command-input"
                    type="text"
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                    placeholder="Ask JARVIS to inspect, analyze, or plan..."
                    className="min-w-0 flex-1 bg-transparent py-2 text-[14px] text-[#F4F7FB] placeholder:text-[#8392A7] focus:outline-none sm:text-[15px]"
                  />
                  <button
                    type="submit"
                    disabled={!command.trim()}
                    className="jarvis-btn-glow inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Run
                  </button>
                </form>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => dispatchCommand('JARVIS, inspect my OpsPilot repository, analyze recent engineering activity, identify potential issues, and prepare a prioritized engineering report')}
                    className="crystal-pill inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-white"
                  >
                    <Terminal className="h-4 w-4 text-sky-300" />
                    Inspect repository
                  </button>
                  <button
                    type="button"
                    onClick={() => dispatchCommand('Analyze my active projects, unresolved bugs, sprint progress, and open incidents. Identify three biggest operational risks.')}
                    className="crystal-pill inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-[#E2E8F0]"
                  >
                    <AlertTriangle className="h-4 w-4 text-amber-300" />
                    Analyze risks
                  </button>
                  <Link
                    to="/coder"
                    className="crystal-pill inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-[#E2E8F0]"
                  >
                    <Code2 className="h-4 w-4 text-emerald-300" />
                    Dev workforce
                  </Link>
                  <button
                    type="button"
                    onClick={() => setJarvisOpen(true)}
                    className="crystal-pill inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-[#E2E8F0]"
                  >
                    <Mic className="h-4 w-4 text-sky-300" />
                    Voice controls
                  </button>
                </div>
              </div>

              <div className="relative flex flex-col items-center justify-center py-2 xl:pl-2">
                <JarvisIntelligenceCore
                  state={coreState}
                  statusText={activeStatusText}
                  size={248}
                  onClick={() => setJarvisOpen(true)}
                />
                <div className="-mt-1 rounded-full border border-white/[0.12] bg-[#080C14]/70 px-3 py-1.5 text-center font-mono text-[13px] font-semibold uppercase tracking-[0.16em] text-sky-100/85 backdrop-blur-md">
                  JARVIS Intelligence Core
                </div>
              </div>
            </div>
          </CrystalCard>

          {/* 6 Tactile Keycap KPI Tiles (Raycast / Sentry inspired) */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            <CrystalKpi label="Projects" value={projects.length} icon={FolderKanban} color="#38BDF8" tone="cyan" to="/projects" />
            <CrystalKpi label="Active Sprints" value={activeSprints} icon={Layers} color="#7DD3FC" tone="cyan" to="/sprints" />
            <CrystalKpi label="Work Items" value={items.length} icon={CheckSquare} color="#34D399" tone="emerald" to="/board" />
            <CrystalKpi
              label="Open Bugs"
              value={openBugs}
              icon={Bug}
              color={openBugs > 0 ? '#FBBF24' : '#34D399'}
              tone={openBugs > 0 ? 'amber' : 'cyan'}
              to="/issues"
            />
            <CrystalKpi
              label="Incidents"
              value={openIncidents}
              icon={AlertTriangle}
              color={openIncidents > 0 ? '#FB7185' : '#34D399'}
              tone={openIncidents > 0 ? 'crimson' : 'cyan'}
              to="/incidents"
            />
            <CrystalKpi
              label="Approvals"
              value={pendingApprovals.length}
              icon={Sparkles}
              color={pendingApprovals.length > 0 ? '#FBBF24' : '#38BDF8'}
              tone={pendingApprovals.length > 0 ? 'amber' : 'cyan'}
              to="/approvals"
            />
          </div>

          {/* Pipeline Chart & Radial Gauges */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <CrystalCard className="p-5 lg:col-span-7">
              <div className="relative z-10 mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div>
                  <p className="text-[15px] font-semibold text-[#F4F7FB]">Work Item Distribution</p>
                  <p className="mt-0.5 text-[13px] text-[#94A3B8]">
                    Live count across Kanban stages
                  </p>
                </div>
                <Link
                  to="/board"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-sky-400 hover:text-sky-300 transition-colors"
                >
                  Open Board <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="relative z-10 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statusData} barSize={34}>
                    <defs>
                      <linearGradient id="crystalBarCyan" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#E0F2FE" stopOpacity={0.95} />
                        <stop offset="22%" stopColor="#38BDF8" stopOpacity={0.9} />
                        <stop offset="100%" stopColor="#0284C7" stopOpacity={0.28} />
                      </linearGradient>
                      <linearGradient id="crystalBarIce" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F0F9FF" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="#2563EB" stopOpacity={0.32} />
                      </linearGradient>
                      <linearGradient id="crystalBarMint" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D1FAE5" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="#10B981" stopOpacity={0.28} />
                      </linearGradient>
                      <linearGradient id="crystalBarAmber" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FEF3C7" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="#F59E0B" stopOpacity={0.28} />
                      </linearGradient>
                      <linearGradient id="crystalBarMuted" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#94A3B8" stopOpacity={0.72} />
                        <stop offset="100%" stopColor="#334155" stopOpacity={0.22} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      stroke="#7C8B9F"
                      tick={{ fill: '#CBD5E1', fontSize: 12.5, fontFamily: 'Inter', fontWeight: 500 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#7C8B9F"
                      tick={{ fill: '#CBD5E1', fontSize: 12.5, fontFamily: 'JetBrains Mono', fontWeight: 500 }}
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(56,189,248,0.08)' }}
                      contentStyle={{
                        backgroundColor: 'rgba(12, 16, 24, 0.96)',
                        border: '1px solid rgba(255,255,255,0.14)',
                        borderRadius: 10,
                        fontSize: 13,
                        fontFamily: 'Inter',
                        color: '#F4F7FB',
                        boxShadow: '0 16px 36px -12px rgba(0,0,0,0.8)',
                      }}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {statusData.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CrystalCard>

            <CrystalCard className="p-5 lg:col-span-5">
              <div className="relative z-10 mb-4 border-b border-white/[0.08] pb-3">
                <p className="text-[15px] font-semibold text-[#F4F7FB]">Completion & Approvals</p>
                <p className="mt-0.5 text-[13px] text-[#94A3B8]">
                  Operational ratios
                </p>
              </div>
              <div className="relative z-10 grid grid-cols-2 gap-3.5">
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

        {/* RIGHT COLUMN — Elevated Context, Feed & Audit Stream */}
        <aside className="xl:col-span-4 flex flex-col gap-5">
          <CrystalCard className="p-5">
            <div className="relative z-10 flex items-center justify-between border-b border-white/[0.08] pb-3">
              <p className="text-[15px] font-semibold text-[#F4F7FB]">System Status</p>
              <Activity className="h-4 w-4 text-[#94A3B8]" />
            </div>
            <dl className="relative z-10 mt-3.5 space-y-3 text-[14px]">
              <div className="flex items-center justify-between">
                <dt className="text-[#94A3B8]">JARVIS State</dt>
                <dd className="rounded-md border border-white/[0.09] bg-white/[0.04] px-2 py-0.5 font-mono text-[13px] font-semibold text-[#F4F7FB]">
                  {coreState}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#94A3B8]">Voice Link</dt>
                <dd className="font-medium capitalize text-[#E2E8F0]">{voiceStatus}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#94A3B8]">Realtime Socket</dt>
                <dd
                  className={
                    socketStatus === 'connected'
                      ? 'inline-flex items-center gap-1.5 font-semibold capitalize text-emerald-400'
                      : 'font-medium capitalize text-[#94A3B8]'
                  }
                >
                  {socketStatus === 'connected' && (
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
                  )}
                  {socketStatus}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#94A3B8]">Pending Approvals</dt>
                <dd className={`text-[15px] font-semibold tabular-nums ${pendingApprovals.length > 0 ? 'text-amber-300' : 'text-[#F4F7FB]'}`}>
                  {pendingApprovals.length}
                </dd>
              </div>
            </dl>
          </CrystalCard>

          {pendingApprovals.length > 0 && (
            <CrystalCard tone="amber" className="p-5">
              <div className="relative z-10 flex items-center justify-between">
                <p className="text-[13px] font-semibold uppercase tracking-wide text-amber-300">
                  Action Required
                </p>
                <Link
                  to="/approvals"
                  className="text-[13px] font-medium text-amber-200 hover:underline"
                >
                  Review
                </Link>
              </div>
              <div className="relative z-10 mt-3 space-y-2">
                {pendingApprovals.slice(0, 3).map((act) => (
                  <div
                    key={act._id}
                    className="flex items-center justify-between gap-2 border-t border-amber-300/20 pt-2 text-[13.5px]"
                  >
                    <span className="truncate text-[#F8FAFC]">{act.title}</span>
                    <GitPullRequest className="h-4 w-4 shrink-0 text-amber-300" />
                  </div>
                ))}
              </div>
            </CrystalCard>
          )}

          <CrystalCard className="p-5">
            <div className="relative z-10 flex items-center justify-between border-b border-white/[0.08] pb-3">
              <p className="text-[15px] font-semibold text-[#F4F7FB]">Recent Transmissions</p>
              <button
                type="button"
                onClick={() => setJarvisOpen(true)}
                className="text-[13px] font-medium text-sky-400 hover:text-sky-300 transition-colors"
              >
                Open JARVIS
              </button>
            </div>
            {recentTransmissions.length === 0 ? (
              <p className="relative z-10 mt-3.5 text-[14px] leading-relaxed text-[#94A3B8]">
                No recent messages. Use the command bar or press{' '}
                <span className="whitespace-nowrap">
                  <kbd className="rounded border border-white/[0.12] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[13px] text-[#CBD5E1]">Ctrl+J</kbd>.
                </span>
              </p>
            ) : (
              <div className="relative z-10 mt-2.5 divide-y divide-white/[0.07]">
                {recentTransmissions.map((m) => (
                  <div key={m.id} className="py-2.5 text-[13.5px]">
                    <span className="font-mono text-[13px] font-semibold uppercase tracking-[0.06em] text-sky-300">
                      {m.role === 'user' ? 'You' : m.agentTitle || 'JARVIS'}
                    </span>
                    <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-[#E2E8F0]">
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

          <CrystalCard className="flex-1 p-5">
            <div className="relative z-10 flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <p className="text-[15px] font-semibold text-[#F4F7FB]">Recent Activity</p>
              </div>
              <Link
                to="/audit"
                className="text-[13px] font-medium text-sky-400 hover:text-sky-300 transition-colors"
              >
                View all
              </Link>
            </div>
            {auditLogs.length === 0 ? (
              <p className="relative z-10 mt-3.5 text-[14px] text-[#94A3B8]">
                No visible audit events (requires audit:read permission).
              </p>
            ) : (
              <div className="relative z-10 mt-2 divide-y divide-white/[0.06]">
                {auditLogs.map((log) => (
                  <div
                    key={log._id}
                    className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-2.5 text-[13.5px] hover:bg-white/[0.04] transition-colors"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400" />
                      <span className="truncate font-mono text-[13px] text-[#E2E8F0]">
                        {log.action}
                      </span>
                    </div>
                    <span className="shrink-0 text-[13px] tabular-nums text-[#94A3B8]">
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

function CrystalKpi({ label, value, icon: Icon, color, tone = 'cyan', to }) {
  return (
    <CrystalCard
      as={Link}
      to={to}
      tone={tone}
      interactive
      className="group flex flex-col justify-between p-4"
    >
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-[#CBD5E1]">
          {label}
        </span>
        {Icon && (
          <Icon className="h-4 w-4 shrink-0 text-[#7C8B9F] transition-colors group-hover:text-sky-300" strokeWidth={1.75} />
        )}
      </div>
      <div className="relative z-10 mt-3 flex items-end justify-between gap-2">
        <span
          className="text-[32px] font-semibold leading-none tabular-nums tracking-tight"
          style={{ color }}
        >
          {value}
        </span>
        <ArrowUpRight className="h-3.5 w-3.5 text-[#7C8B9F] opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
    </CrystalCard>
  );
}
