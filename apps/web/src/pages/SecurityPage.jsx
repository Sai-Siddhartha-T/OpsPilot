import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/primitives';

export function SecurityPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState('high');
  const [source, setSource] = useState('manual');
  const [remediation, setRemediation] = useState('');

  const { data: res } = useQuery({
    queryKey: ['ops', 'security'],
    queryFn: () => api.get('/api/v1/ops/security-findings'),
  });
  const findings = res?.data ?? [];

  const createFinding = useMutation({
    mutationFn: () =>
      api.post('/api/v1/ops/security-findings', { title, severity, source, remediation }),
    onSuccess: () => {
      setOpen(false);
      setTitle('');
      setRemediation('');
      void queryClient.invalidateQueries({ queryKey: ['ops', 'security'] });
    },
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/api/v1/ops/security-findings/${id}`, { status }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['ops', 'security'] }),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Security Center</h1>
          <p className="mt-1 text-sm text-slate-400">
            Track SAST, dependency, secret, and RBAC findings through remediation.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Log Finding
        </Button>
      </div>

      {findings.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title="No open security findings"
          description="Log vulnerabilities or RBAC review items to track remediation status across the organization."
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border-subtle bg-white/[0.02] text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Finding</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Logged</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {findings.map((f) => (
                <tr key={f._id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-100">{f.title}</p>
                    {f.remediation && <p className="text-[11px] text-slate-500">{f.remediation}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge className="uppercase font-mono text-[10px]">{f.severity}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400">{f.source}</td>
                  <td className="px-4 py-3">
                    <Select
                      className="w-36 h-8 text-xs"
                      value={f.status}
                      onChange={(e) => updateStatus.mutate({ id: f._id, status: e.target.value })}
                    >
                      <option value="open">Open</option>
                      <option value="in_remediation">In Remediation</option>
                      <option value="mitigated">Mitigated</option>
                      <option value="accepted">Accepted</option>
                    </Select>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-500">
                    {formatRelativeTime(f.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Log Security Finding">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createFinding.mutate();
          }}
          className="space-y-4"
        >
          <Input required placeholder="Rotate expired staging webhook secret" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Select value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
            <Select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="manual">Manual</option>
              <option value="sast">SAST</option>
              <option value="dependency">Dependency</option>
              <option value="secret">Secret Scan</option>
              <option value="rbac">RBAC Audit</option>
            </Select>
          </div>
          <Textarea placeholder="Recommended remediation..." value={remediation} onChange={(e) => setRemediation(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" size="sm">Log</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
