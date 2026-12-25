import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/primitives';

const COLORS = ['#6366f1', '#22d3ee', '#10b981', '#f59e0b', '#f43f5e'];

function toChartData(obj) {
  return Object.entries(obj || {}).map(([name, value], i) => ({
    name,
    value,
    color: COLORS[i % COLORS.length],
  }));
}

export function AnalyticsPage() {
  const { data: res } = useQuery({
    queryKey: ['ops', 'analytics'],
    queryFn: () => api.get('/api/v1/ops/analytics'),
  });
  const analytics = res?.data;
  const totals = analytics?.totals ?? {};

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Engineering Analytics</h1>
        <p className="mt-1 text-sm text-slate-400">
          Real-time aggregations computed directly from MongoDB across delivery, SRE, security, and GitHub.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        {[
          ['Work Items', totals.workItems ?? 0],
          ['Points Done', totals.completedPoints ?? 0],
          ['Open Incidents', totals.openIncidents ?? 0],
          ['Deployed', totals.deployedReleases ?? 0],
          ['Open Findings', totals.openFindings ?? 0],
          ['Synced PRs', totals.pullRequests ?? 0],
        ].map(([label, val]) => (
          <Card key={label} className="p-4">
            <p className="text-[11px] text-slate-400">{label}</p>
            <p className="mt-2 font-mono text-2xl font-bold text-white">{val}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Work Items by Type" data={toChartData(analytics?.workItemsByType)} />
        <ChartCard title="Incidents by Severity" data={toChartData(analytics?.incidentsBySeverity)} />
        <ChartCard title="Security Findings by Severity" data={toChartData(analytics?.findingsBySeverity)} />
        <ChartCard title="Pull Requests by State" data={toChartData(analytics?.prsByState)} />
      </div>
    </div>
  );
}

function ChartCard({ title, data }) {
  return (
    <Card>
      <h2 className="mb-4 text-sm font-semibold text-white">{title}</h2>
      <div className="h-56">
        {data.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            No live records yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <XAxis dataKey="name" stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="#64748b" fontSize={12} allowDecimals={false} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0C111C',
                  borderColor: 'rgba(148,163,184,0.2)',
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {data.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}
