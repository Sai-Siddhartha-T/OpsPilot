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
import {
  JarvisIntelligenceCore,
  resolveCoreState,
} from '@/components/jarvis/JarvisIntelligenceCore.jsx';
import { TelemetryGauge } from '@/components/visualization/TelemetryGauge.jsx';
import { Badge, Button } from '@/components/ui/primitives';

const STAGE_COLORS = {
  backlog: '#46596D',
  todo: '#35D7FF',
  in_progress: '#8AE7FF',
  in_review: '#FFB547',
  done: '#55E6C1',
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
    color: STAGE_COLORS[status],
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
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="mx-auto max-w-[1600px] space-y-4"
    >
      {/* Spatial Workspace Grid: Center Core + Right Contextual Intelligence */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* CENTER — JARVIS Intelligence Core Command Environment */}
        <section className="xl:col-span-8 flex flex-col gap-4">
          <div className="tech-panel tech-brackets tech-grid overflow-hidden rounded-md p-5 sm:p-6">
            {/* Top Technical Readout Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3">
              <div>
                <p className="tech-label text-core-cyan/90">
                  OPSPILOT // JARVIS INTELLIGENCE CORE
                </p>
                <h1 className="mt-1.5 font-display text-lg font-semibold tracking-wide text-ink-primary sm:text-xl">
                  Command Environment — {user?.name?.split(' ')[0] ?? 'Operator'}
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="border-core-cyan/30 bg-core-cyan/10 text-core-ice">
                  ORG: {org?.name ?? 'DEFAULT'}
                </Badge>
                <Badge className="text-ink-secondary">
                  PROVIDER: {String(llmProvider || 'gemini').toUpperCase()}
                </Badge>
              </div>
            </div>

            {/* Central Holographic Core */}
            <div className="flex flex-col items-center justify-center py-4 sm:py-6">
              <JarvisIntelligenceCore
                state={coreState}
                statusText={activeStatusText}
                size={268}
                onClick={() => setJarvisOpen(true)}
              />

              {/* Quick Governed Intelligence Directives */}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button
                  size="sm"
                  variant="cyan"
                  onClick={() =>
                    dispatchCommand(
                      'JARVIS, inspect my OpsPilot repository, analyze its recent engineering activity, identify potential issues, and prepare a prioritized engineering report'
                    )
                  }
                >
                  <Terminal className="h-3 w-3" />
                  Inspect OpsPilot Repo
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    dispatchCommand(
                      'Analyze my active projects, unresolved bugs, sprint progress, and open incidents. Identify three biggest operational risks.'
                    )
                  }
                >
                  <AlertTriangle className="h-3 w-3 text-core-amber" />
                  Analyze Risks
                </Button>
                <Link to="/coder">
                  <Button size="sm" variant="secondary">
                    <Code2 className="h-3 w-3 text-core-mint" />
                    Dev Workforce
                  </Button>
                </Link>
                <Button size="sm" variant="secondary" onClick={() => setJarvisOpen(true)}>
                  <Mic className="h-3 w-3 text-core-cyan" />
                  Voice / Drawer
                </Button>
              </div>
            </div>

            {/* Direct Core Command Line */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                dispatchCommand(command);
              }}
              className="mt-1 flex items-center gap-2 rounded-sm border border-core-cyan/30 bg-canvas/90 px-3 py-2 focus-within:border-core-cyan/70"
            >
              <span className="font-mono text-[10px] tracking-widest text-core-cyan">&gt;_</span>
              <label htmlFor="core-command-input" className="sr-only">
                Transmit instruction to JARVIS
              </label>
              <input
                id="core-command-input"
                type="text"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="Transmit directive to JARVIS (e.g. inspect OpsPilot repo, launch coding session, analyze risks)..."
                className="flex-1 bg-transparent font-mono text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none"
              />
              <Button type="submit" size="sm" variant="cyan" disabled={!command.trim()}>
                <Send className="h-3 w-3" />
                Transmit
              </Button>
            </form>
          </div>

          {/* Precision Telemetry Strip (Real Live MongoDB Counts) */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <TelemetryCell label="Projects" value={projects.length} accent="#35D7FF" to="/projects" />
            <TelemetryCell label="Active Sprints" value={activeSprints} accent="#8AE7FF" to="/sprints" />
            <TelemetryCell label="Work Items" value={items.length} accent="#55E6C1" to="/board" />
            <TelemetryCell
              label="Open Bugs"
              value={openBugs}
              accent={openBugs > 0 ? '#FFB547' : '#55E6C1'}
              to="/issues"
            />
            <TelemetryCell
              label="Incidents"
              value={openIncidents}
              accent={openIncidents > 0 ? '#FF5263' : '#55E6C1'}
              to="/incidents"
            />
            <TelemetryCell
              label="Approvals"
              value={pendingApprovals.length}
              accent={pendingApprovals.length > 0 ? '#FFB547' : '#35D7FF'}
              to="/approvals"
            />
          </div>

          {/* Technical Instrumentation Row (Custom Charts — Zero Purple Donuts) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="tech-panel rounded-md p-4 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between border-b border-line-subtle pb-2">
                <div>
                  <p className="tech-label">PIPELINE // WORK ITEM DISTRIBUTION</p>
                  <p className="mt-1 text-[11px] text-ink-secondary">
                    Live count across Kanban stages
                  </p>
                </div>
                <Link
                  to="/board"
                  className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-core-cyan hover:underline"
                >
                  Board <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statusData} barSize={26}>
                    <CartesianGrid stroke="rgba(104,184,220,0.08)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      stroke="#46596D"
                      tick={{ fill: '#8293A6', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#46596D"
                      tick={{ fill: '#8293A6', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(53,215,255,0.06)' }}
                      contentStyle={{
                        backgroundColor: '#090F18',
                        border: '1px solid rgba(53,215,255,0.3)',
                        borderRadius: 2,
                        fontSize: 11,
                        fontFamily: 'JetBrains Mono',
                        color: '#E8F1F8',
                      }}
                    />
                    <Bar dataKey="count" radius={[2, 2, 0, 0]}>
                      {statusData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="tech-panel rounded-md p-4 lg:col-span-5">
              <div className="mb-3 border-b border-line-subtle pb-2">
                <p className="tech-label">TELEMETRY // RADIAL INSTRUMENTS</p>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Real-time operational ratios
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <TelemetryGauge
                  label="Completed"
                  value={doneItems}
                  max={Math.max(items.length, 1)}
                  color="#55E6C1"
                  sublabel={`of ${items.length} items`}
                />
                <TelemetryGauge
                  label="Approvals"
                  value={pendingApprovals.length}
                  max={Math.max(pendingApprovals.length, 5)}
                  color={pendingApprovals.length > 0 ? '#FFB547' : '#35D7FF'}
                  sublabel="pending HITL"
                />
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT — Contextual Intelligence & Live Audit Panel */}
        <aside className="xl:col-span-4 flex flex-col gap-4">
          {/* Active Core Status */}
          <div className="tech-panel tech-brackets rounded-md p-4">
            <div className="flex items-center justify-between border-b border-line-subtle pb-2">
              <p className="tech-label">CONTEXT // ACTIVE STATE</p>
              <Activity className="h-3.5 w-3.5 text-core-cyan" />
            </div>
            <dl className="mt-3 space-y-2 font-mono text-[11px]">
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted uppercase tracking-wider text-[10px]">Core Mode</dt>
                <dd className="text-core-ice">{coreState}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted uppercase tracking-wider text-[10px]">Voice Link</dt>
                <dd className="text-ink-primary uppercase">{voiceStatus}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted uppercase tracking-wider text-[10px]">Socket Bus</dt>
                <dd className={socketStatus === 'connected' ? 'text-core-mint' : 'text-ink-secondary'}>
                  {socketStatus}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted uppercase tracking-wider text-[10px]">Pending HITL</dt>
                <dd className={pendingApprovals.length > 0 ? 'text-core-amber' : 'text-ink-primary'}>
                  {pendingApprovals.length}
                </dd>
              </div>
            </dl>
          </div>

          {/* Pending Approvals Alert Strip */}
          {pendingApprovals.length > 0 && (
            <div className="tech-panel rounded-md border-core-amber/40 bg-core-amber/[0.06] p-4">
              <div className="flex items-center justify-between">
                <p className="tech-label text-core-amber">HITL // ACTION REQUIRED</p>
                <Link
                  to="/approvals"
                  className="font-mono text-[10px] uppercase tracking-wider text-core-amber hover:underline"
                >
                  Review
                </Link>
              </div>
              <div className="mt-2.5 space-y-1.5">
                {pendingApprovals.slice(0, 3).map((act) => (
                  <div
                    key={act._id}
                    className="flex items-center justify-between gap-2 border-t border-core-amber/15 pt-1.5 text-[11px]"
                  >
                    <span className="truncate text-ink-primary">{act.title}</span>
                    <GitPullRequest className="h-3 w-3 shrink-0 text-core-amber" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Transmissions */}
          <div className="tech-panel rounded-md p-4">
            <div className="flex items-center justify-between border-b border-line-subtle pb-2">
              <p className="tech-label">FEED // JARVIS TRANSMISSIONS</p>
              <button
                type="button"
                onClick={() => setJarvisOpen(true)}
                className="font-mono text-[10px] uppercase tracking-wider text-core-cyan hover:underline"
              >
                Open Core
              </button>
            </div>
            {recentTransmissions.length === 0 ? (
              <p className="mt-3 font-mono text-[11px] text-ink-muted">
                No active transmissions. Use the command bar or press Cmd/Ctrl+J.
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-line-subtle">
                {recentTransmissions.map((m) => (
                  <div key={m.id} className="py-2 text-xs">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-core-cyan">
                      {m.role === 'user' ? 'HUMAN DIRECTIVE' : m.agentTitle || 'JARVIS'}
                    </span>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-secondary">
                      {String(m.error || m.content || 'Processing...')
                        .replace(/[*_`#]/g, '')
                        .replace(/\s+/g, ' ')
                        .trim()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Audit Stream */}
          <div className="tech-panel flex-1 rounded-md p-4">
            <div className="flex items-center justify-between border-b border-line-subtle pb-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-core-mint" />
                <p className="tech-label">AUDIT // LIVE EVENT STREAM</p>
              </div>
              <Link
                to="/audit"
                className="font-mono text-[10px] uppercase tracking-wider text-core-cyan hover:underline"
              >
                View All
              </Link>
            </div>
            {auditLogs.length === 0 ? (
              <p className="mt-3 font-mono text-[11px] text-ink-muted">
                No visible audit events (requires `audit:read` permission).
              </p>
            ) : (
              <div className="mt-2 divide-y divide-line-subtle">
                {auditLogs.map((log) => (
                  <div
                    key={log._id}
                    className="flex items-center justify-between gap-2 py-2 text-[11px]"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-core-cyan/70" />
                      <span className="truncate font-mono text-[10px] text-ink-primary">
                        {log.action}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[9px] text-ink-muted">
                      {formatRelativeTime(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </motion.div>
  );
}

function TelemetryCell({ label, value, accent, to }) {
  return (
    <Link
      to={to}
      className="tech-panel group flex flex-col justify-between rounded-sm px-3 py-2.5 transition-colors hover:border-core-cyan/45"
    >
      <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-secondary">
        {label}
      </span>
      <span
        className="mt-1.5 font-mono text-2xl font-semibold tracking-tight"
        style={{ color: accent }}
      >
        {value}
      </span>
    </Link>
  );
}
