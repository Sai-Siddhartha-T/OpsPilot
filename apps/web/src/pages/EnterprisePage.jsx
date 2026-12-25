import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DollarSign, KeyRound, MessageSquareText, Plus, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, Input, Select, Textarea } from '@/components/ui/primitives';

export function EnterprisePage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('finops');
  const [error, setError] = useState(null);

  // FinOps form
  const [resource, setResource] = useState('');
  const [amountUsd, setAmountUsd] = useState('');
  const [projectKey, setProjectKey] = useState('OPS');
  const [utilizationPct, setUtilizationPct] = useState('45');

  // Meeting form
  const [mTitle, setMTitle] = useState('');
  const [mTranscript, setMTranscript] = useState('');
  const [mConsent, setMConsent] = useState(false);

  // API key form
  const [keyName, setKeyName] = useState('');
  const [createdKey, setCreatedKey] = useState(null);

  const { data: finopsRes } = useQuery({
    queryKey: ['enterprise', 'finops'],
    queryFn: () => api.get('/api/v1/enterprise/finops'),
  });
  const { data: meetingsRes } = useQuery({
    queryKey: ['enterprise', 'meetings'],
    queryFn: () => api.get('/api/v1/enterprise/meetings'),
  });
  const { data: govRes } = useQuery({
    queryKey: ['enterprise', 'governance'],
    queryFn: () => api.get('/api/v1/enterprise/governance'),
  });

  const addCost = useMutation({
    mutationFn: () =>
      api.post('/api/v1/enterprise/finops', {
        resource,
        projectKey,
        amountUsd: Number(amountUsd),
        utilizationPct: Number(utilizationPct),
        period: new Date().toISOString().slice(0, 7),
      }),
    onSuccess: () => {
      setResource('');
      setAmountUsd('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['enterprise', 'finops'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to log cost'),
  });

  const addMeeting = useMutation({
    mutationFn: () =>
      api.post('/api/v1/enterprise/meetings', {
        title: mTitle,
        transcript: mTranscript,
        participantConsent: mConsent,
      }),
    onSuccess: () => {
      setMTitle('');
      setMTranscript('');
      setMConsent(false);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['enterprise', 'meetings'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to save meeting'),
  });

  const createKey = useMutation({
    mutationFn: () =>
      api.post('/api/v1/enterprise/governance/api-keys', {
        name: keyName,
        scopes: ['project:read', 'github:read'],
      }),
    onSuccess: (res) => {
      setKeyName('');
      setCreatedKey(res.data.plaintextKey);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['enterprise', 'governance'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create API key'),
  });

  const finops = finopsRes?.data;
  const meetings = meetingsRes?.data ?? [];
  const gov = govRes?.data;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Enterprise Intelligence</h1>
        <p className="mt-1 text-sm text-slate-400">
          FinOps cost attribution, consent-gated Meeting Intelligence, scoped API keys, and governance controls.
        </p>
      </div>

      <div className="flex gap-2 border-b border-border-subtle pb-3">
        {[
          { id: 'finops', label: 'FinOps & Cost', icon: DollarSign },
          { id: 'meetings', label: 'Meeting Intel', icon: MessageSquareText },
          { id: 'governance', label: 'Governance & Keys', icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium border ${
                tab === t.id
                  ? 'border-accent-indigo/30 bg-accent-indigo/15 text-white'
                  : 'border-transparent text-slate-400 hover:bg-white/5'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {tab === 'finops' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="p-4">
              <p className="text-xs text-slate-400">Tracked Spend</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">${finops?.totalUsd ?? 0}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-400">Idle Resources (&lt;20% util)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-300">
                {finops?.idleResources?.length ?? 0}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-400">Cost Anomalies (Z-Score)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-rose-300">
                {finops?.anomalies?.length ?? 0}
              </p>
            </Card>
          </div>
          <Card>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addCost.mutate();
              }}
              className="grid grid-cols-1 gap-2 sm:grid-cols-5"
            >
              <Input required placeholder="Resource (e.g., eks-gpu-node)" value={resource} onChange={(e) => setResource(e.target.value)} />
              <Input placeholder="Project Key" value={projectKey} onChange={(e) => setProjectKey(e.target.value)} />
              <Input required type="number" step="0.01" placeholder="USD" value={amountUsd} onChange={(e) => setAmountUsd(e.target.value)} />
              <Input type="number" placeholder="Util %" value={utilizationPct} onChange={(e) => setUtilizationPct(e.target.value)} />
              <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5" /> Log Cost</Button>
            </form>
          </Card>
        </div>
      )}

      {tab === 'meetings' && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addMeeting.mutate();
              }}
              className="space-y-3"
            >
              <Input required placeholder="Architecture Sync — Auth Migration" value={mTitle} onChange={(e) => setMTitle(e.target.value)} />
              <Textarea required placeholder="Paste transcript lines (use keywords like 'Decided' or 'Action' for extraction)..." value={mTranscript} onChange={(e) => setMTranscript(e.target.value)} />
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={mConsent} onChange={(e) => setMConsent(e.target.checked)} />
                I confirm all meeting participants consented to transcription & AI analysis.
              </label>
              <Button type="submit" size="sm">Extract Insights & ADR</Button>
            </form>
          </Card>
          {meetings.map((m) => (
            <Card key={m._id} className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">{m.title}</span>
                <span className="font-mono text-[10px] text-slate-500">{formatRelativeTime(m.createdAt)}</span>
              </div>
              <p className="text-slate-400">{m.summary}</p>
              {m.decisions?.length > 0 && (
                <div>
                  <span className="font-semibold text-emerald-300">Decisions:</span>{' '}
                  {m.decisions.join(' • ')}
                </div>
              )}
              {m.actionItems?.length > 0 && (
                <div>
                  <span className="font-semibold text-accent-cyan">Actions:</span>{' '}
                  {m.actionItems.join(' • ')}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === 'governance' && (
        <div className="space-y-4">
          <Card className="space-y-2 text-xs">
            <h3 className="text-sm font-semibold text-white">Active Policy Snapshot</h3>
            <p className="text-slate-400">
              Data Retention: <span className="font-mono text-white">{gov?.policy?.dataRetentionDays ?? 365} days</span> •
              AI Write Approval: <span className="font-mono text-emerald-300">{String(gov?.policy?.requireHumanApprovalForAiWrites ?? true)}</span> •
              SSO: <span className="font-mono text-slate-200">{gov?.policy?.ssoProvider ?? 'none'}</span>
            </p>
          </Card>
          <Card className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="h-4 w-4 text-accent-cyan" /> Scoped API Keys
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createKey.mutate();
              }}
              className="flex gap-2"
            >
              <Input required placeholder="ci-readonly-bot" value={keyName} onChange={(e) => setKeyName(e.target.value)} />
              <Button type="submit" size="sm">Generate Key</Button>
            </form>
            {createdKey && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 font-mono text-xs text-amber-200 break-all">
                Copy now (shown only once): {createdKey}
              </div>
            )}
            <div className="space-y-2">
              {(gov?.apiKeys ?? []).map((k) => (
                <div key={k._id} className="flex items-center justify-between rounded-lg border border-border-subtle bg-canvas/60 px-3 py-2 text-xs">
                  <span className="font-medium text-white">{k.name}</span>
                  <Badge className="font-mono text-[10px]">{k.prefix}...</Badge>
                  <Badge className="font-mono text-[10px]">{k.revokedAt ? 'revoked' : 'active'}</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
