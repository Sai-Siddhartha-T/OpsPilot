import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Clock,
  ExternalLink,
  GitBranch,
  GitPullRequest,
  Link2,
  RefreshCw,
  Star,
  Unlink,
  Webhook,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';

const REASON_MESSAGES = {
  invalid_state: 'Invalid GitHub authorization state. Please click Connect GitHub again.',
  state_invalid_or_expired: 'Authorization session expired or was already used. Please try again.',
  invalid_installation_id: 'GitHub returned an invalid installation identifier.',
  missing_oauth_code: 'GitHub did not return an OAuth authorization code.',
  installation_not_authorized_for_user: 'Your GitHub account does not have access to that installation.',
  insufficient_github_privileges: 'Organization admin privileges are required to connect this GitHub App installation.',
  installation_already_linked: 'This GitHub installation is already connected to another OpsPilot organization.',
  verification_failed: 'Failed to verify the GitHub installation. Please try again.',
};

const INSTALL_STATUS_META = {
  active: { label: 'Connected', className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' },
  pending_approval: { label: 'Pending Approval', className: 'border-amber-500/30 bg-amber-500/10 text-amber-300' },
  suspended: { label: 'Suspended', className: 'border-orange-500/30 bg-orange-500/10 text-orange-300' },
  disconnected: { label: 'Disconnected', className: 'border-slate-600/50 bg-slate-700/30 text-slate-400' },
};

export function GitHubPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState('repos');
  const [syncMsg, setSyncMsg] = useState(null);
  const [syncErr, setSyncErr] = useState(null);
  const [connecting, setConnecting] = useState(false);

  const { data: statusRes } = useQuery({
    queryKey: ['github', 'status'],
    queryFn: () => api.get('/api/v1/github/status'),
  });
  const { data: reposRes } = useQuery({
    queryKey: ['github', 'repos'],
    queryFn: () => api.get('/api/v1/github/repositories'),
  });
  const { data: prsRes } = useQuery({
    queryKey: ['github', 'prs'],
    queryFn: () => api.get('/api/v1/github/pull-requests'),
  });
  const { data: webhooksRes } = useQuery({
    queryKey: ['github', 'webhooks'],
    queryFn: () => api.get('/api/v1/github/webhooks'),
  });

  useEffect(() => {
    const ghStatus = searchParams.get('github_status');
    if (!ghStatus) return;

    if (ghStatus === 'connected') {
      setSyncErr(null);
      setSyncMsg('GitHub App connected and repositories synchronized successfully.');
    } else if (ghStatus === 'pending_approval') {
      setSyncErr(null);
      setSyncMsg('Installation request submitted. Waiting for GitHub organization admin approval.');
    } else if (ghStatus === 'sync_partial') {
      setSyncMsg(null);
      setSyncErr('GitHub connected, but initial repository sync encountered an error. Click Sync Repositories to retry.');
    } else if (ghStatus === 'suspended') {
      setSyncMsg(null);
      setSyncErr('GitHub installation is currently suspended on GitHub.');
    } else {
      const reason = searchParams.get('reason') || '';
      setSyncMsg(null);
      setSyncErr(REASON_MESSAGES[reason] || 'GitHub connection failed. Please try again.');
    }

    void queryClient.invalidateQueries({ queryKey: ['github'] });
    const next = new URLSearchParams(searchParams);
    next.delete('github_status');
    next.delete('reason');
    next.delete('installation_id');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, queryClient]);

  const connectMutation = useMutation({
    mutationFn: () => api.post('/api/v1/github/connect', {}),
    onMutate: () => {
      setConnecting(true);
      setSyncErr(null);
      setSyncMsg(null);
    },
    onSuccess: (res) => {
      const url = res?.data?.installUrl;
      if (url) {
        window.location.assign(url);
      } else {
        setConnecting(false);
        setSyncErr('Server did not return a GitHub App installation URL.');
      }
    },
    onError: (err) => {
      setConnecting(false);
      setSyncErr(err instanceof ApiError ? err.message : 'Unable to start GitHub connection flow');
    },
  });

  const syncMutation = useMutation({
    mutationFn: () => api.post('/api/v1/github/sync', {}),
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

  const disconnectMutation = useMutation({
    mutationFn: (installationId) => api.delete(`/api/v1/github/installations/${installationId}`),
    onSuccess: () => {
      setSyncErr(null);
      setSyncMsg('GitHub installation disconnected.');
      void queryClient.invalidateQueries({ queryKey: ['github'] });
    },
    onError: (err) => {
      setSyncErr(err instanceof ApiError ? err.message : 'Failed to disconnect installation');
    },
  });

  const status = statusRes?.data;
  const installations = status?.installations ?? [];
  const activeInstallations = installations.filter((i) => i.status === 'active');
  const repos = reposRes?.data ?? [];
  const prs = prsRes?.data ?? [];
  const webhooks = webhooksRes?.data ?? [];

  const connectionStateLabel = connecting
    ? 'Connecting...'
    : syncMutation.isPending
      ? 'Syncing...'
      : activeInstallations.length > 0
        ? `Connected (${activeInstallations.length})`
        : installations.some((i) => i.status === 'pending_approval')
          ? 'Pending Approval'
          : installations.some((i) => i.status === 'suspended')
            ? 'Suspended'
            : installations.length > 0
              ? 'Disconnected'
              : 'Not connected';

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">GitHub Intelligence</h1>
          <p className="mt-1 text-sm text-slate-400">
            Connect personal or organization GitHub accounts with OAuth-verified App installation and live webhooks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => connectMutation.mutate()}
            disabled={connectMutation.isPending || connecting || !status?.appConfigured}
          >
            <Link2 className="h-3.5 w-3.5" />
            {connecting ? 'Redirecting to GitHub...' : 'Connect GitHub'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending || !status?.appConfigured || activeInstallations.length === 0}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
            {syncMutation.isPending ? 'Syncing...' : 'Sync Repositories'}
          </Button>
        </div>
      </div>

      {syncMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{syncMsg}</span>
        </div>
      )}
      {syncErr && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{syncErr}</span>
        </div>
      )}

      {/* Status Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatusCard label="Connection" ok={activeInstallations.length > 0} value={connectionStateLabel} />
        <StatusCard
          label="Webhook HMAC"
          ok={Boolean(status?.webhookSecretConfigured)}
          value={status?.webhookSecretConfigured ? 'Verified' : 'Unset'}
        />
        <StatusCard
          label="BullMQ / Redis"
          ok={Boolean(status?.redisReady)}
          value={status?.redisReady ? 'Queued' : 'Inline fallback'}
        />
        <Card>
          <p className="text-xs text-slate-400">Synced Footprint</p>
          <p className="mt-2 font-mono text-xl font-bold text-white">
            {status?.repoCount ?? 0} <span className="text-xs font-normal text-slate-500">repos</span>{' '}
            • {status?.openPrCount ?? 0} <span className="text-xs font-normal text-slate-500">open PRs</span>
          </p>
        </Card>
      </div>

      {/* Connected Installations */}
      {installations.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {installations.map((inst) => {
            const meta = INSTALL_STATUS_META[inst.status] || INSTALL_STATUS_META.disconnected;
            return (
              <Card key={inst._id || inst.installationId} className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-white">
                      {inst.accountLogin || `Installation #${inst.installationId}`}
                    </span>
                    <Badge className={meta.className}>{meta.label}</Badge>
                  </div>
                  <p className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                    <span>{inst.accountType || 'Account'}</span>
                    <span>•</span>
                    <span>Repos: {inst.repositorySelection || 'unknown'}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {inst.lastSyncedAt ? formatRelativeTime(inst.lastSyncedAt) : 'Not synced yet'}
                    </span>
                  </p>
                </div>
                {inst.status !== 'disconnected' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => disconnectMutation.mutate(inst.installationId)}
                    disabled={disconnectMutation.isPending}
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    Disconnect
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      )}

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
              onClick={() => setTab(t.id)}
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
            title="No repositories connected yet"
            description="Click 'Connect GitHub' to authorize OpsPilot on your personal account or organization and automatically sync repositories."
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
                      className="inline-flex items-center gap-1.5 truncate text-sm font-semibold text-white hover:text-accent-cyan"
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
            description="Connect GitHub or send a pull_request webhook to populate PR telemetry."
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
                        <span className="mr-1.5 font-mono text-accent-cyan">#{pr.number}</span>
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

function StatusCard({ label, ok, value }) {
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
