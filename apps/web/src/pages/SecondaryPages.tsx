import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  CheckCircle2,
  CircleDashed,
  GitBranch,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { AuditLogDTO, MemberDTO, ReadinessDTO } from '@/lib/types';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Card, EmptyState } from '@/components/ui/primitives';

export function TeamPage() {
  const { data: membersRes } = useQuery({
    queryKey: ['members'],
    queryFn: () => api.get<{ data: MemberDTO[] }>('/api/v1/orgs/members'),
  });
  const members = membersRes?.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Team & RBAC</h1>
        <p className="mt-1 text-sm text-slate-400">
          Organization members and server-enforced role permissions.
        </p>
      </div>

      {members.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No members loaded"
          description="Organization memberships will appear here."
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border-subtle bg-white/[0.02] text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Last Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {members.map((m) => (
                <tr key={m._id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-100">{m.userId?.name}</p>
                    <p className="text-[11px] text-slate-500">{m.userId?.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge className="font-mono uppercase border-accent-indigo/30 bg-accent-indigo/10 text-indigo-200">
                      {m.role}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
                      {m.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-500">
                    {formatRelativeTime(m.userId?.lastLoginAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

export function AuditPage() {
  const { data: auditRes, error } = useQuery({
    queryKey: ['audit-logs', 'full'],
    queryFn: () => api.get<{ data: AuditLogDTO[] }>('/api/v1/orgs/audit-logs?limit=100'),
    retry: false,
  });
  const logs = auditRes?.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Audit Logs</h1>
        <p className="mt-1 text-sm text-slate-400">
          Immutable tenant-scoped trail of authentication, RBAC, and engineering actions.
        </p>
      </div>

      {error ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="Permission required"
          description="Viewing audit logs requires the audit:read permission (owner, admin, engineering_manager, or security)."
        />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="No audit events yet"
          description="Actions performed within your organization will be recorded here."
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border-subtle bg-white/[0.02] text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Resource</th>
                <th className="px-4 py-3">Trace ID</th>
                <th className="px-4 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {logs.map((log) => (
                <tr key={log._id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <Badge className="font-mono text-[10px]">{log.action}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400">
                    {log.actorType}:{log.actorId.slice(-6)}
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    {log.resourceType}{' '}
                    <span className="font-mono text-slate-500">{log.resourceId.slice(-6)}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                    {log.traceId?.slice(0, 8) ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-500">
                    {formatRelativeTime(log.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

export function StatusPage() {
  const { data: readiness } = useQuery({
    queryKey: ['api-readiness'],
    queryFn: () => api.get<ReadinessDTO>('/ready'),
    refetchInterval: 15000,
  });

  const checks = [
    { label: 'MongoDB Atlas', ok: readiness?.checks.mongodb === 'up', detail: readiness?.checks.mongodb ?? 'checking' },
    { label: 'GitHub App Integration', ok: Boolean(readiness?.checks.githubAppConfigured), detail: 'Credentials in .env (Phase 3 sync)' },
    { label: 'Gemini AI Provider', ok: Boolean(readiness?.checks.geminiConfigured), detail: 'Primary LLM (Phase 4)' },
    { label: 'OpenAI Provider', ok: Boolean(readiness?.checks.openaiConfigured), detail: 'Optional adapter' },
    { label: 'Anthropic Provider', ok: Boolean(readiness?.checks.anthropicConfigured), detail: 'Optional adapter' },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">System Status</h1>
        <p className="mt-1 text-sm text-slate-400">
          Live readiness diagnostics reported by <code className="font-mono">/ready</code>.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3">
        {checks.map((c) => (
          <Card key={c.label} className="flex items-center justify-between py-4">
            <div className="flex items-center gap-3">
              <Activity className="h-4 w-4 text-slate-400" />
              <div>
                <p className="text-sm font-medium text-white">{c.label}</p>
                <p className="text-xs text-slate-500">{c.detail}</p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 font-mono text-xs ${
                c.ok ? 'text-emerald-400' : 'text-slate-500'
              }`}
            >
              {c.ok ? <CheckCircle2 className="h-4 w-4" /> : <CircleDashed className="h-4 w-4" />}
              {c.ok ? 'READY' : 'NOT CONFIGURED'}
            </span>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function GitHubPlaceholderPage() {
  return (
    <div className="mx-auto max-w-3xl py-10">
      <EmptyState
        icon={<GitBranch className="h-5 w-5" />}
        title="GitHub Intelligence — Phase 3"
        description="Your GitHub App credentials and PEM key are already detected in .env. Phase 3 wires HMAC-verified webhooks, BullMQ + Redis workers, repository sync, PR review telemetry, and CI/CD run tracking directly into this view."
      />
    </div>
  );
}
