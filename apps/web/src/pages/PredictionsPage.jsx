import { useQuery } from '@tanstack/react-query';
import { AlertCircle, BarChart2, ShieldAlert, TrendingUp, Users } from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '@/lib/api';
import { Badge, Card } from '@/components/ui/primitives';

export function PredictionsPage() {
  const { data: res, isLoading } = useQuery({
    queryKey: ['predictions'],
    queryFn: () => api.get('/api/v1/predictions'),
  });
  const data = res?.data;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Predictive Engineering Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Statistical/ML forecasting backed strictly by observed data and MAE/RMSE validation — never fabricated LLM numbers.
          </p>
        </div>
        <Badge
          className={
            data?.aiServiceUp
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
          }
        >
          ML Engine: {data?.aiServiceUp ? 'Online' : 'Offline'}
        </Badge>
      </div>

      {isLoading ? (
        <Card className="text-xs font-mono text-slate-400">Running statistical pipelines...</Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Sprint Forecast */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <TrendingUp className="h-4 w-4 text-accent-cyan" />
                Sprint Completion Forecast
              </h2>
              <StatusBadge status={data?.sprintForecast?.status} />
            </div>
            {data?.sprintForecast?.status === 'ok' ? (
              <div className="space-y-3">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-3xl font-bold text-white">
                    {data.sprintForecast.predictedNextPoints}
                  </span>
                  <span className="text-xs text-slate-400">
                    pts (90% CI: {data.sprintForecast.confidenceInterval.low}–
                    {data.sprintForecast.confidenceInterval.high})
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 font-mono text-[11px] text-slate-400">
                  <span>MAE: {data.sprintForecast.metrics.mae}</span>
                  <span>RMSE: {data.sprintForecast.metrics.rmse}</span>
                  <span>n={data.sprintForecast.sampleCount} sprints</span>
                </div>
              </div>
            ) : (
              <InsufficientBanner reason={data?.sprintForecast?.reason} />
            )}
          </Card>

          {/* Release Risk */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                Release Risk Assessment
              </h2>
              <StatusBadge status={data?.releaseRisk?.status} />
            </div>
            {data?.releaseRisk?.status === 'ok' ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-3xl font-bold text-white">
                    {data.releaseRisk.riskScore}/100
                  </span>
                  <Badge className="uppercase font-mono">{data.releaseRisk.riskLevel} risk</Badge>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
                  <span>Critical Bugs: {data.releaseRisk.drivers.openCriticalBugs}</span>
                  <span>Open Incidents: {data.releaseRisk.drivers.openIncidents}</span>
                  <span>High Sec Findings: {data.releaseRisk.drivers.openHighSecurityFindings}</span>
                  <span>Open PRs: {data.releaseRisk.drivers.openPullRequests}</span>
                </div>
              </div>
            ) : (
              <InsufficientBanner reason={data?.releaseRisk?.reason} />
            )}
          </Card>

          {/* Workload Imbalance */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Users className="h-4 w-4 text-accent-indigo" />
                Workload Imbalance (Z-Score)
              </h2>
              <StatusBadge status={data?.workloadImbalance?.status} />
            </div>
            {data?.workloadImbalance?.status === 'ok' ? (
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.workloadImbalance.assignees}>
                    <XAxis dataKey="assigneeId" stroke="#64748b" fontSize={10} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="assignedLoad" radius={[6, 6, 0, 0]}>
                      {data.workloadImbalance.assignees.map((a) => (
                        <Cell key={a.assigneeId} fill={a.overloaded ? '#f43f5e' : '#6366f1'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <InsufficientBanner reason={data?.workloadImbalance?.reason} />
            )}
          </Card>

          {/* Repeated Defect Patterns */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <BarChart2 className="h-4 w-4 text-accent-rose" />
                Repeated Defect Patterns
              </h2>
              <StatusBadge status={data?.defectPatterns?.status} />
            </div>
            {data?.defectPatterns?.status === 'ok' ? (
              <div className="space-y-2">
                {data.defectPatterns.topLabels.map((l) => (
                  <div key={l.label} className="flex items-center justify-between text-xs">
                    <Badge className="font-mono text-[10px]">{l.label}</Badge>
                    <span className="font-mono text-slate-300">{l.count} bugs</span>
                  </div>
                ))}
              </div>
            ) : (
              <InsufficientBanner reason={data?.defectPatterns?.reason} />
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }) {
  return (
    <Badge
      className={
        status === 'ok'
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 font-mono text-[10px]'
          : 'border-amber-500/30 bg-amber-500/10 text-amber-300 font-mono text-[10px]'
      }
    >
      {status === 'ok' ? 'validated' : 'insufficient_data'}
    </Badge>
  );
}

function InsufficientBanner({ reason }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-dashed border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200/90">
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
      <span>{reason || 'Not enough historical data yet to produce a validated forecast.'}</span>
    </div>
  );
}
