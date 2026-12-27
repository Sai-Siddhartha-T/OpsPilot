import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/primitives';

const percent = (value) => value == null ? 'Unavailable' : `${(value * 100).toFixed(1)}%`;
const duration = (value) => value == null ? 'Unavailable' : `${(value / 1000).toFixed(2)} s`;
const cost = (value) => value == null ? 'Unavailable' : `$${value.toFixed(5)}`;
const initialFilters = { repository: '', outcome: '', from: '', to: '' };

export function EngineeringEvidencePage() {
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: '25' });
  if (filters.repository.trim()) params.set('repository', filters.repository.trim());
  if (filters.outcome) params.set('outcome', filters.outcome);
  if (filters.from) params.set('from', `${filters.from}T00:00:00.000Z`);
  if (filters.to) params.set('to', `${filters.to}T23:59:59.999Z`);
  const query = useQuery({
    queryKey: ['coder', 'evidence', params.toString()],
    queryFn: () => api.get(`/api/v1/coder/evidence?${params}`),
  });
  const data = query.data?.data;
  const summary = data?.summary;
  const change = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }));
  const field = 'rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-sm text-slate-100';
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Engineering Evidence</h1>
        <p className="mt-1 text-sm text-slate-400">Recorded coding sessions and verification results for this organization.</p>
      </div>
      <Card>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault(); setFilters({ ...draft }); setPage(1);
        }}>
          <label className="grid gap-1 text-xs text-slate-400">Repository
            <input className={field} value={draft.repository} placeholder="owner/repository" onChange={(e) => change('repository', e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs text-slate-400">Outcome
            <select className={field} value={draft.outcome} onChange={(e) => change('outcome', e.target.value)}>
              <option value="">All outcomes</option>
              {['successful', 'failed', 'rejected', 'incomplete', 'unverified'].map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          {['from', 'to'].map((key) => <label key={key} className="grid gap-1 text-xs text-slate-400">{key === 'from' ? 'From (UTC)' : 'To (UTC)'}
            <input type="date" className={field} value={draft[key]} onChange={(e) => change(key, e.target.value)} />
          </label>)}
          <button className="rounded-lg bg-cyan-700 px-4 py-2 text-sm text-white" type="submit">Apply filters</button>
        </form>
      </Card>
      {query.isLoading && <p className="text-sm text-slate-400">Loading evidence…</p>}
      {query.isError && <p role="alert" className="text-sm text-rose-300">Could not load evidence. <button className="underline" onClick={() => query.refetch()}>Retry</button></p>}
      {summary && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Total sessions', summary.total], ['Verified successes', summary.outcomes.successful],
            ['Failed', summary.outcomes.failed], ['Incomplete / unverified', summary.outcomes.incomplete + summary.outcomes.unverified],
            ['Test pass rate', percent(summary.testPassRate)], ['Approval rate', percent(summary.approvalRate)],
            ['Rejection rate', percent(summary.rejectionRate)], ['Recovery rate', percent(summary.recoveryRate)],
            ['Successful duration', duration(summary.averageSuccessfulDurationMs)],
            ['Successful cost estimate', cost(summary.averageSuccessfulEstimatedCostUsd)],
            ['Successes without intervention', `${summary.withoutHuman} / ${summary.humanKnown} measured`],
            ['Tool failures', summary.toolFailures],
          ].map(([label, value]) => <Card key={label} className="p-4">
            <p className="text-xs text-slate-400">{label}</p><p className="mt-2 text-xl font-semibold text-white">{value}</p>
          </Card>)}
        </div>
        <p className="text-xs text-slate-400">Success requires a passing test run against the recorded change commit. Missing evidence remains unverified. Rejected sessions {summary.outcomes.rejected}. Duration samples {summary.durationSampleCount}. Cost samples {summary.costSampleCount}.</p>
        <Card>
          <h2 className="mb-3 font-semibold text-white">Agent stages</h2>
          {summary.agents.length ? summary.agents.map((agent) => <p key={agent.agent} className="text-sm text-slate-300">{agent.agent} · {agent.completed} completed · {agent.failed} failed · {agent.incomplete} incomplete</p>) : <p className="text-sm text-slate-400">No recorded agent stages.</p>}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold text-white">Execution records</h2>
          {!data.rows.length && <p className="text-sm text-slate-400">No matching sessions.</p>}
          <div className="space-y-2">{data.rows.map((row) => <details key={row._id} className="rounded-lg border border-border-subtle p-3 text-sm text-slate-300">
            <summary className="cursor-pointer">{row.repoFullName} · {row.outcome} · {new Date(row.createdAt).toLocaleString()}</summary>
            <div className="mt-2 space-y-1 text-xs">
              <p>Session {row._id}</p><p>Base commit {row.baseCommit || 'Unavailable'}</p><p>Commit {row.commitSha || 'Unavailable'}</p>
              <p>Approval {row.approvalStatus || 'Unavailable'} · Repairs {row.repairAttempts || 0}</p>
              {(row.verificationRuns || []).map((run, i) => <p key={i}>{run.kind} · {run.status} · {run.command} · exit {run.exitCode ?? 'Unavailable'} · commit {run.testedCommit || 'Unavailable'}{run.artifactRef ? ` · ${run.artifactRef}` : ''}</p>)}
              {!row.verificationRuns?.length && <p>No recorded verification commands.</p>}
            </div>
          </details>)}</div>
          <div className="mt-4 flex items-center gap-3 text-sm text-slate-300">
            <button disabled={page === 1} className="disabled:opacity-40" onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} · {data.total} records</span>
            <button disabled={page * data.limit >= data.total} className="disabled:opacity-40" onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </Card>
      </>}
    </div>
  );
}
