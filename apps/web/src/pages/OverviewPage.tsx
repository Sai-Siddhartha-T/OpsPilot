import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  Bug,
  FolderKanban,
  KanbanSquare,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import type { AuditLogDTO, ProjectDTO, SprintDTO, WorkItemDTO } from '@/lib/types';
import { formatRelativeTime, STATUS_META } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { Badge, Button, Card } from '@/components/ui/primitives';

const STATUS_COLORS: Record<string, string> = {
  backlog: '#64748b',
  todo: '#38bdf8',
  in_progress: '#6366f1',
  in_review: '#f59e0b',
  done: '#10b981',
  cancelled: '#475569',
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: '#f43f5e',
  high: '#f59e0b',
  medium: '#6366f1',
  low: '#64748b',
};

export function OverviewPage() {
  const user = useAuthStore((s) => s.user);
  const setJarvisOpen = useAuthStore((s) => s.setJarvisOpen);

  const { data: projectsRes } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ data: ProjectDTO[] }>('/api/v1/projects'),
  });
  const { data: sprintsRes } = useQuery({
    queryKey: ['sprints'],
    queryFn: () => api.get<{ data: SprintDTO[] }>('/api/v1/sprints'),
  });
  const { data: itemsRes } = useQuery({
    queryKey: ['work-items'],
    queryFn: () => api.get<{ data: WorkItemDTO[] }>('/api/v1/work-items'),
  });
  const { data: auditRes } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => api.get<{ data: AuditLogDTO[] }>('/api/v1/orgs/audit-logs?limit=8'),
    retry: false,
  });

  const projects = projectsRes?.data ?? [];
  const sprints = sprintsRes?.data ?? [];
  const items = itemsRes?.data ?? [];
  const auditLogs = auditRes?.data ?? [];

  const openBugs = items.filter((i) => i.type === 'bug' && i.status !== 'done' && i.status !== 'cancelled').length;
  const activeSprints = sprints.filter((s) => s.status === 'active').length;

  const statusData = (['backlog', 'todo', 'in_progress', 'in_review', 'done'] as const).map(
    (status) => ({
      name: STATUS_META[status].label,
      count: items.filter((i) => i.status === status).length,
      color: STATUS_COLORS[status],
    })
  );

  const priorityData = (['critical', 'high', 'medium', 'low'] as const)
    .map((p) => ({
      name: p.charAt(0).toUpperCase() + p.slice(1),
      value: items.filter((i) => i.priority === p).length,
      color: PRIORITY_COLORS[p],
    }))
    .filter((d) => d.value > 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto max-w-7xl space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Welcome back, {user?.name?.split(' ')[0] ?? 'Operator'}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Live engineering operations telemetry across your organization.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link to="/board">
            <Button variant="secondary" size="sm">
              <KanbanSquare className="h-3.5 w-3.5" />
              Open Board
            </Button>
          </Link>
          <Button variant="cyan" size="sm" onClick={() => setJarvisOpen(true)}>
            <Sparkles className="h-3.5 w-3.5" />
            Launch JARVIS
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Active Projects"
          value={projects.length}
          icon={<FolderKanban className="h-4 w-4 text-accent-indigo" />}
          hint="Tenant-isolated"
        />
        <KpiCard
          label="Active Sprints"
          value={activeSprints}
          icon={<Layers className="h-4 w-4 text-accent-cyan" />}
          hint={`${sprints.length} total sprints`}
        />
        <KpiCard
          label="Work Items"
          value={items.length}
          icon={<Activity className="h-4 w-4 text-accent-emerald" />}
          hint={`${items.filter((i) => i.status === 'done').length} completed`}
        />
        <KpiCard
          label="Open Bugs"
          value={openBugs}
          icon={<Bug className="h-4 w-4 text-accent-rose" />}
          hint="Requires triage"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Work Item Distribution</h2>
              <p className="text-xs text-slate-400">Live count by Kanban workflow stage</p>
            </div>
            <Link
              to="/board"
              className="inline-flex items-center gap-1 text-xs text-accent-cyan hover:underline"
            >
              View board <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData}>
                <XAxis
                  dataKey="name"
                  stroke="#64748b"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#64748b"
                  fontSize={12}
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.06)' }}
                  contentStyle={{
                    backgroundColor: '#0C111C',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {statusData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold text-white">Priority Breakdown</h2>
          <p className="text-xs text-slate-400">Across all work items</p>
          <div className="mt-4 h-52">
            {priorityData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Create work items to populate priority telemetry.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={priorityData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={4}
                  >
                    {priorityData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0C111C',
                      borderColor: 'rgba(148,163,184,0.2)',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {/* Audit Activity */}
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent-emerald" />
            <h2 className="text-sm font-semibold text-white">Recent Audit Activity</h2>
          </div>
          <Link to="/audit" className="text-xs text-accent-cyan hover:underline">
            View all
          </Link>
        </div>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">
            No audit events visible (requires `audit:read` permission or recent actions).
          </p>
        ) : (
          <div className="divide-y divide-border-subtle">
            {auditLogs.map((log) => (
              <div key={log._id} className="flex items-center justify-between py-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <Badge className="font-mono text-[10px]">{log.action}</Badge>
                  <span className="text-slate-300">
                    {log.resourceType}{' '}
                    <span className="font-mono text-slate-500">{log.resourceId.slice(-6)}</span>
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {formatRelativeTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </motion.div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  hint,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  hint: string;
}) {
  return (
    <Card className="relative overflow-hidden">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 border border-border-subtle">
          {icon}
        </div>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-white">{value}</p>
      <p className="mt-1 font-mono text-[10px] text-slate-500">{hint}</p>
    </Card>
  );
}
