import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, AlertTriangle, Plus, Server, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/primitives';

export function ServiceMapPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('platform');
  const [tier, setTier] = useState('tier1');
  const [sloTargetPct, setSloTargetPct] = useState('99.9');
  const [currentAvailabilityPct, setCurrentAvailabilityPct] = useState('99.95');
  const [dependencies, setDependencies] = useState('');
  const [commanderResult, setCommanderResult] = useState(null);

  const { data: servicesRes } = useQuery({
    queryKey: ['sre', 'services'],
    queryFn: () => api.get('/api/v1/sre/services'),
  });
  const { data: alertsRes } = useQuery({
    queryKey: ['sre', 'alerts'],
    queryFn: () => api.get('/api/v1/sre/alerts'),
  });
  const { data: metricsRes } = useQuery({
    queryKey: ['sre', 'metrics-summary'],
    queryFn: () => api.get('/api/v1/sre/metrics-summary'),
  });

  const services = servicesRes?.data ?? [];
  const alerts = alertsRes?.data ?? [];
  const summary = metricsRes?.data;

  const createService = useMutation({
    mutationFn: () =>
      api.post('/api/v1/sre/services', {
        name,
        owner,
        tier,
        sloTargetPct: Number(sloTargetPct),
        currentAvailabilityPct: Number(currentAvailabilityPct),
        dependencies: dependencies
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      setOpen(false);
      setName('');
      setDependencies('');
      void queryClient.invalidateQueries({ queryKey: ['sre', 'services'] });
    },
  });

  const runCommander = useMutation({
    mutationFn: () => api.post('/api/v1/sre/incident-commander', {}),
    onSuccess: (res) => setCommanderResult(res.data),
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Service Map & SLOs</h1>
          <p className="mt-1 text-sm text-slate-400">
            Service ownership, dependencies, error budgets, MTTA/MTTR, alert deduplication, and AI Incident Commander.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="cyan" size="sm" onClick={() => runCommander.mutate()} disabled={runCommander.isPending}>
            <Sparkles className="h-3.5 w-3.5" />
            {runCommander.isPending ? 'Correlating...' : 'Run Incident Commander'}
          </Button>
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Register Service
          </Button>
        </div>
      </div>

      {/* MTTA / MTTR Summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Open Incidents" value={summary?.openIncidents ?? 0} />
        <Kpi label="Resolved Incidents" value={summary?.resolvedIncidents ?? 0} />
        <Kpi label="Avg MTTA" value={summary?.mttaMinutes != null ? `${summary.mttaMinutes}m` : '—'} />
        <Kpi label="Avg MTTR" value={summary?.mttrMinutes != null ? `${summary.mttrMinutes}m` : '—'} />
      </div>

      {/* Incident Commander Output */}
      {commanderResult && (
        <Card className="border-accent-cyan/30 bg-accent-cyan/5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-accent-cyan">
              AI Incident Commander Correlation
            </span>
            <Badge className="font-mono text-[12px]">
              productionChangesApplied: false
            </Badge>
          </div>
          <div className="space-y-2">
            {(commanderResult.recommendations || []).map((rec, i) => (
              <div key={i} className="rounded-lg border border-border-subtle bg-canvas/70 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">
                    {rec.action} → <span className="font-mono text-accent-cyan">{rec.target}</span>
                  </span>
                  {rec.requiresApproval && (
                    <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-300 font-mono text-[12px]">
                      approval required
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-slate-400">{rec.rationale}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Services */}
      {services.length === 0 ? (
        <EmptyState
          icon={<Server className="h-5 w-5" />}
          title="No services registered"
          description="Register core APIs, workers, and databases to track SLOs, error budgets, and dependency health."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => (
            <Card key={s._id} className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">{s.name}</span>
                <Badge className="font-mono text-[12px] uppercase">{s.tier}</Badge>
              </div>
              <p className="text-[12px] text-slate-400">
                Owner: <span className="text-slate-200">{s.owner}</span> • Health:{' '}
                <span className="text-emerald-400">{s.health}</span>
              </p>
              <div>
                <div className="mb-1 flex justify-between font-mono text-[12px] text-slate-400">
                  <span>SLO {s.sloTargetPct}% (avail {s.currentAvailabilityPct}%)</span>
                  <span>Budget {s.errorBudgetRemainingPct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/5">
                  <div
                    className={`h-full rounded-full ${
                      s.errorBudgetRemainingPct > 30 ? 'bg-emerald-400' : 'bg-rose-400'
                    }`}
                    style={{ width: `${s.errorBudgetRemainingPct}%` }}
                  />
                </div>
              </div>
              {s.dependencies?.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {s.dependencies.map((d) => (
                    <Badge key={d} className="font-mono text-[12px]">→ {d}</Badge>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Alerts */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          Deduplicated Alert Feed ({alerts.length})
        </h2>
        {alerts.length === 0 ? (
          <Card className="text-xs text-slate-500">No firing alerts ingested.</Card>
        ) : (
          <div className="space-y-2">
            {alerts.map((a) => (
              <Card key={a._id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div className="flex items-center gap-2">
                  <Badge className="font-mono uppercase text-[12px]">{a.severity}</Badge>
                  <span className="font-mono text-accent-cyan">{a.serviceName}</span>
                  <span className="text-slate-300">{a.message}</span>
                </div>
                <div className="flex items-center gap-3 font-mono text-[12px] text-slate-500">
                  <span>x{a.occurrences}</span>
                  <span>{formatRelativeTime(a.lastSeenAt)}</span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Register Service">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createService.mutate();
          }}
          className="space-y-4"
        >
          <Input required placeholder="opspilot-api" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Owner team" value={owner} onChange={(e) => setOwner(e.target.value)} />
            <Select value={tier} onChange={(e) => setTier(e.target.value)}>
              <option value="tier0">Tier 0</option>
              <option value="tier1">Tier 1</option>
              <option value="tier2">Tier 2</option>
              <option value="tier3">Tier 3</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" step="0.01" placeholder="SLO %" value={sloTargetPct} onChange={(e) => setSloTargetPct(e.target.value)} />
            <Input type="number" step="0.01" placeholder="Availability %" value={currentAvailabilityPct} onChange={(e) => setCurrentAvailabilityPct(e.target.value)} />
          </div>
          <Input placeholder="Dependencies (comma-separated: mongodb, redis)" value={dependencies} onChange={(e) => setDependencies(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" size="sm">Register</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function Kpi({ label, value }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between text-[12px] text-slate-400">
        <span>{label}</span>
        <Activity className="h-3.5 w-3.5 text-slate-500" />
      </div>
      <p className="mt-2 font-mono text-2xl font-bold text-white">{value}</p>
    </Card>
  );
}
