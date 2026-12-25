import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus } from 'lucide-react';
import type { SprintStatus } from '@opspilot/shared';
import { api } from '@/lib/api';
import type { ProjectDTO, SprintDTO, WorkItemDTO } from '@/lib/types';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/primitives';

export function SprintsPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [projectId, setProjectId] = useState('');
  const [status, setStatus] = useState<SprintStatus>('planned');

  const { data: projectsRes } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ data: ProjectDTO[] }>('/api/v1/projects'),
  });
  const { data: sprintsRes } = useQuery({
    queryKey: ['sprints'],
    queryFn: () => api.get<{ data: SprintDTO[] }>('/api/v1/sprints'),
  });
  const { data: itemsRes } = useQuery({
    queryKey: ['work-items'],
    queryFn: () => api.get<{ data: WorkItemDTO[] }>('/api/v1/work-items'),
  });

  const projects = projectsRes?.data ?? [];
  const sprints = sprintsRes?.data ?? [];
  const items = itemsRes?.data ?? [];

  const createSprint = useMutation({
    mutationFn: () =>
      api.post('/api/v1/sprints', {
        projectId: projectId || projects[0]?._id,
        name,
        goal,
        status,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sprints'] });
      setOpen(false);
      setName('');
      setGoal('');
    },
  });

  const updateSprintStatus = useMutation({
    mutationFn: ({ id, next }: { id: string; next: SprintStatus }) =>
      api.patch(`/api/v1/sprints/${id}`, { status: next }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['sprints'] }),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Sprints & Backlog</h1>
          <p className="mt-1 text-sm text-slate-400">
            Plan delivery cycles and track sprint completion in real time.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)} disabled={projects.length === 0}>
          <Plus className="h-3.5 w-3.5" />
          New Sprint
        </Button>
      </div>

      {sprints.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-5 w-5" />}
          title="No sprints yet"
          description="Create a sprint to organize work items into focused delivery iterations."
        />
      ) : (
        <div className="space-y-4">
          {sprints.map((s) => {
            const sprintItems = items.filter((i) => i.sprintId === s._id);
            const doneCount = sprintItems.filter((i) => i.status === 'done').length;
            const pct = sprintItems.length ? Math.round((doneCount / sprintItems.length) * 100) : 0;

            return (
              <Card key={s._id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-white">{s.name}</h3>
                      <Badge
                        className={
                          s.status === 'active'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : s.status === 'completed'
                              ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300'
                              : ''
                        }
                      >
                        {s.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{s.goal || 'No sprint goal set.'}</p>
                  </div>
                  <Select
                    className="w-36"
                    value={s.status}
                    onChange={(e) =>
                      updateSprintStatus.mutate({ id: s._id, next: e.target.value as SprintStatus })
                    }
                  >
                    <option value="planned">Planned</option>
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                  </Select>
                </div>

                <div>
                  <div className="mb-1.5 flex justify-between font-mono text-[11px] text-slate-400">
                    <span>
                      {doneCount} / {sprintItems.length} items completed
                    </span>
                    <span>{pct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-accent-indigo to-accent-cyan transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Create Sprint">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createSprint.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs text-slate-300">Project</label>
            <Select
              value={projectId || projects[0]?._id || ''}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.key} — {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Sprint Name</label>
            <Input
              required
              placeholder="Sprint 1 — Core Foundation"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Goal</label>
            <Textarea
              placeholder="Deliver auth, RBAC, and live Kanban board..."
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Status</label>
            <Select value={status} onChange={(e) => setStatus(e.target.value as SprintStatus)}>
              <option value="planned">Planned</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={createSprint.isPending}>
              Create Sprint
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
