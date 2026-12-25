import { useQuery } from '@tanstack/react-query';
import { Activity, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Button, Card } from '@/components/ui/primitives';

export function TraceExplorerPage() {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['sre', 'traces'],
    queryFn: () => api.get('/api/v1/sre/traces'),
    refetchInterval: 15_000,
  });

  const spans = data?.data || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Activity className="h-5 w-5 text-accent-cyan" />
            Trace Explorer
          </h1>
          <p className="text-xs text-slate-400">
            W3C traceparent HTTP spans across Express (optional Jaeger UI on port 16686 via{' '}
            <code className="font-mono">--profile observability</code>).
          </p>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={() => refetch()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <Card className="overflow-x-auto p-0">
        {isLoading ? (
          <p className="p-6 text-xs text-slate-400">Loading traces...</p>
        ) : spans.length === 0 ? (
          <p className="p-6 text-xs text-slate-400">No spans recorded yet. Trigger an API call to populate traces.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border-subtle text-[10px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Trace ID</th>
                <th className="px-4 py-2.5">Operation</th>
                <th className="px-4 py-2.5">Service</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/60">
              {spans.map((s) => (
                <tr key={`${s.traceId}-${s.spanId}`} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-2 font-mono text-[10px] text-accent-cyan">
                    {String(s.traceId).slice(0, 12)}…
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-100">{s.name}</td>
                  <td className="px-4 py-2 text-slate-400">{s.service}</td>
                  <td className="px-4 py-2">
                    <Badge
                      className={
                        s.status === 'error'
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      }
                    >
                      {s.statusCode || s.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-[11px] text-slate-300">
                    {s.durationMs} ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
