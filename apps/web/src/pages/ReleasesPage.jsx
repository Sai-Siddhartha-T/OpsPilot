import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Rocket } from 'lucide-react';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/primitives';

export function ReleasesPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState('');
  const [environment, setEnvironment] = useState('staging');
  const [notes, setNotes] = useState('');

  const { data: res } = useQuery({
    queryKey: ['ops', 'releases'],
    queryFn: () => api.get('/api/v1/ops/releases'),
  });
  const releases = res?.data ?? [];

  const createRelease = useMutation({
    mutationFn: () => api.post('/api/v1/ops/releases', { version, environment, notes }),
    onSuccess: () => {
      setOpen(false);
      setVersion('');
      setNotes('');
      void queryClient.invalidateQueries({ queryKey: ['ops', 'releases'] });
    },
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/api/v1/ops/releases/${id}`, { status }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['ops', 'releases'] }),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Releases</h1>
          <p className="mt-1 text-sm text-slate-400">
            Track version rollouts across dev, staging, and production environments.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> New Release
        </Button>
      </div>

      {releases.length === 0 ? (
        <EmptyState
          icon={<Rocket className="h-5 w-5" />}
          title="No releases logged"
          description="Create your first release entry to coordinate readiness checks and deployments."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {releases.map((r) => (
            <Card key={r._id} className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-bold text-accent-cyan">{r.version}</span>
                  <Badge className="uppercase font-mono text-[10px]">{r.environment}</Badge>
                </div>
                <Select
                  className="w-36"
                  value={r.status}
                  onChange={(e) => updateStatus.mutate({ id: r._id, status: e.target.value })}
                >
                  <option value="draft">Draft</option>
                  <option value="ready">Ready</option>
                  <option value="deployed">Deployed</option>
                  <option value="rolled_back">Rolled Back</option>
                </Select>
              </div>
              <p className="text-xs text-slate-400">{r.notes || 'No release notes.'}</p>
              <p className="font-mono text-[10px] text-slate-500">
                Created {formatRelativeTime(r.createdAt)}
                {r.deployedAt ? ` • Deployed ${formatRelativeTime(r.deployedAt)}` : ''}
              </p>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Create Release">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRelease.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <Input required placeholder="v1.4.0" value={version} onChange={(e) => setVersion(e.target.value)} />
            <Select value={environment} onChange={(e) => setEnvironment(e.target.value)}>
              <option value="dev">Dev</option>
              <option value="staging">Staging</option>
              <option value="production">Production</option>
            </Select>
          </div>
          <Textarea placeholder="Changelog and rollback plan..." value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" size="sm">Create</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
