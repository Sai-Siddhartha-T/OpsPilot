import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  GitBranch,
  GitPullRequest,
  RefreshCw,
  Star,
  Webhook,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';

interface GitHubStatusDTO {
  appConfigured: boolean;
  webhookSecretConfigured: boolean;
  defaultInstallationId: number | null;
  redisReady: boolean;
  repoCount: number;
  openPrCount: number;
}

interface RepoDTO {
  _id: string;
  fullName: string;
  isPrivate: boolean;
  defaultBranch: string;
  language?: string | null;
  description?: string | null;
  openIssuesCount: number;
  stars: number;
  htmlUrl: string;
  lastSyncedAt: string;
}

interface PrDTO {
  _id: string;
  repoFullName: string;
  number: number;
  title: string;
  state: 'open' | 'closed' | 'merged';
  draft: boolean;
  authorLogin: string;
  headBranch: string;
  baseBranch: string;
  htmlUrl: string;
  updatedAtRemote: string;
}

interface WebhookDTO {
  _id: string;
  deliveryId: string;
  event: string;
  action?: string;
  repositoryFullName?: string;
  status: string;
  error?: string;
  receivedAt: string;
}

export function GitHubPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'repos' | 'prs' | 'webhooks'>('repos');
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [syncErr, setSyncErr] = useState<string | null>(null);

  const { data: statusRes } = useQuery({
    queryKey: ['github', 'status'],
    queryFn: () => api.get<{ data: GitHubStatusDTO }>('/api/v1/github/status'),
  });
  const { data: reposRes } = useQuery({
    queryKey: ['github', 'repos'],
    queryFn: () => api.get<{ data: RepoDTO[] }>('/api/v1/github/repositories'),
  });
  const { data: prsRes } = useQuery({
    queryKey: ['github', 'prs'],
    queryFn: () => api.get<{ data: PrDTO[] }>('/api/v1/github/pull-requests'),
  });
  const { data: webhooksRes } = useQuery({
    queryKey: ['github', 'webhooks'],
    queryFn: () => api.get<{ data: WebhookDTO[] }>('/api/v1/github/webhooks'),
  });

  const syncMutation = useMutation({
    mutationFn: () => api.post<{ data: { reposSynced: number; prsSynced: number } }>('/api/v1/github/sync', {}),
    onSuccess: (res) => {
      setSyncErr(null);
      setSyncMsg(`Synced ${res.data.reposSynced} repositories and ${res.data.prsSynced} pull requests.`);
      void queryClient.invalidateQueries({ queryKey: ['github'] });
    },
    onError: (err) => {
      setSyncMsg(null);
      setSyncErr(err instanceof ApiError ? err.message : 'GitHub sync failed');
    },
  });

  const status = statusRes?.data;
  const repos = reposRes?.data ?? [];
  const prs = prsRes?.data ?? [];
  const webhooks = webhooksRes?.data ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">GitHub Intelligence</h1>
          <p className="mt-1 text-sm text-slate-400">
            App-authenticated repository sync, pull request telemetry, and HMAC-verified webhooks.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => syncMutation.mutate()}
          disabled={syncMutation.isPending || !status?.appConfigured}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
          {syncMutation.isPending ? 'Syncing...' : 'Sync Repositories'}
        </Button>
      </div>

      {syncMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {syncMsg}
        </div>
      )}
      {syncErr && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {syncErr}
        </div>
      )}

      {/* Status Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatusCard label="GitHub App" ok={Boolean(status?.appConfigured)} value={status?.appConfigured ? 'Configured' : 'Missing'} />
        <StatusCard label="Webhook HMAC" ok={Boolean(status?.webhookSecretConfigured)} value={status?.webhookSecretConfigured ? 'Verified' : 'Unset'} />
        <StatusCard label="BullMQ / Redis" ok={Boolean(status?.redisReady)} value={status?.redisReady ? 'Queued' : 'Inline fallback'} />
        <Card>
          <p className="text-xs text-slate-400">Synced Footprint</p>
          <p className="mt-2 font-mono text-xl font-bold text-white">
            {status?.repoCount ?? 0} <span className="text-xs font-normal text-slate-500">repos</span>{' '}
            • {status?.openPrCount ?? 0} <span className="text-xs font-normal text-slate-500">open PRs</span>
          </p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border-subtle pb-3">
        {[
          { id: 'repos', label: `Repositories (${repos.length})`, icon: GitBranch },
          { id: 'prs', label: `Pull Requests (${prs.length})`, icon: GitPullRequest },
          { id: 'webhooks', label: `Webhook Deliveries (${webhooks.length})`, icon: Webhook },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-accent-indigo/15 text-white border border-accent-indigo/30'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'repos' &&
        (repos.length === 0 ? (
          <EmptyState
            icon={<GitBranch className="h-5 w-5" />}
            title="No repositories synced yet"
            description="Click 'Sync Repositories' to fetch repositories and pull requests from your configured GitHub App installation."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {repos.map((r) => (
              <Card key={r._id} className="flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={r.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-accent-cyan truncate"
                    >
                      {r.fullName}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                    <Badge className="font-mono text-[10px]">
                      {r.isPrivate ? 'private' : 'public'}
                    </Badge>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs text-slate-400">
                    {r.description || 'No repository description.'}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 font-mono text-[10px] text-slate-500">
                  <span>{r.language || 'Unknown'}</span>
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3 w-3" /> {r.stars}
                  </span>
                  <span>{r.defaultBranch}</span>
                </div>
              </Card>
            ))}
          </div>
        ))}

      {tab === 'prs' &&
        (prs.length === 0 ? (
          <EmptyState
            icon={<GitPullRequest className="h-5 w-5" />}
            title="No pull requests synced"
            description="Sync repositories or send a GitHub pull_request webhook to populate PR telemetry."
          />
        ) : (
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-subtle bg-white/[0.02] text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">PR</th>
                  <th className="px-4 py-3">Repository</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3">Branches</th>
                  <th className="px-4 py-3">Author</th>
                  <th className="px-4 py-3 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {prs.map((pr) => (
                  <tr key={pr._id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <a
                        href={pr.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-slate-100 hover:text-accent-cyan"
                      >
                        <span className="font-mono text-accent-cyan mr-1.5">#{pr.number}</span>
                        {pr.title}
                      </a>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">{pr.repoFullName}</td>
                    <td className="px-4 py-3">
                      <Badge
                        className={
                          pr.state === 'open'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : pr.state === 'merged'
                              ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300'
                              : ''
                        }
                      >
                        {pr.state}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {pr.headBranch} → {pr.baseBranch}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{pr.authorLogin}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-500">
                      {formatRelativeTime(pr.updatedAtRemote)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ))}

      {tab === 'webhooks' &&
        (webhooks.length === 0 ? (
          <EmptyState
            icon={<Webhook className="h-5 w-5" />}
            title="No webhook deliveries received"
            description="Point your GitHub App webhook URL to POST /api/v1/webhooks/github to inspect signed deliveries here."
          />
        ) : (
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-subtle bg-white/[0.02] text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Delivery ID</th>
                  <th className="px-4 py-3">Repository</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {webhooks.map((w) => (
                  <tr key={w._id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-mono text-accent-cyan">
                      {w.event}
                      {w.action ? `.${w.action}` : ''}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {w.deliveryId.slice(0, 12)}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{w.repositoryFullName || '—'}</td>
                    <td className="px-4 py-3">
                      <Badge>{w.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-500">
                      {formatRelativeTime(w.receivedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ))}
    </div>
  );
}

function StatusCard({ label, ok, value }: { label: string; ok: boolean; value: string }) {
  return (
    <Card>
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-2 inline-flex items-center gap-1.5 text-sm font-semibold ${ok ? 'text-emerald-400' : 'text-amber-300'}`}>
        {ok ? <CheckCircle2 className="h-4 w-4" /> : <CircleDashed className="h-4 w-4" />}
        {value}
      </p>
    </Card>
  );
}
