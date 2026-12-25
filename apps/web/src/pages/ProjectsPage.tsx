import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '@/lib/api';
import type { ProjectDTO, WorkspaceDTO } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/primitives';

export function ProjectsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const setActiveProjectId = useAuthStore((s) => s.setActiveProjectId);

  const [wsModal, setWsModal] = useState(false);
  const [projModal, setProjModal] = useState(false);
  const [wsName, setWsName] = useState('');
  const [wsSlug, setWsSlug] = useState('');
  const [projName, setProjName] = useState('');
  const [projKey, setProjKey] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projWsId, setProjWsId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: workspacesRes } = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => api.get<{ data: WorkspaceDTO[] }>('/api/v1/orgs/workspaces'),
  });
  const { data: projectsRes } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ data: ProjectDTO[] }>('/api/v1/projects'),
  });

  const workspaces = workspacesRes?.data ?? [];
  const projects = projectsRes?.data ?? [];

  const createWorkspace = useMutation({
    mutationFn: () => api.post('/api/v1/orgs/workspaces', { name: wsName, slug: wsSlug }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      setWsModal(false);
      setWsName('');
      setWsSlug('');
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create workspace'),
  });

  const createProject = useMutation({
    mutationFn: () =>
      api.post('/api/v1/projects', {
        workspaceId: projWsId || workspaces[0]?._id,
        name: projName,
        key: projKey.toUpperCase(),
        description: projDesc,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      setProjModal(false);
      setProjName('');
      setProjKey('');
      setProjDesc('');
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create project'),
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Projects & Workspaces</h1>
          <p className="mt-1 text-sm text-slate-400">
            Organize repositories, sprints, and delivery streams inside tenant-isolated workspaces.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setWsModal(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Workspace
          </Button>
          <Button size="sm" onClick={() => setProjModal(true)} disabled={workspaces.length === 0}>
            <Plus className="h-3.5 w-3.5" />
            New Project
          </Button>
        </div>
      </div>

      {/* Workspaces strip */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 mr-1">Workspaces:</span>
        {workspaces.map((ws) => (
          <Badge key={ws._id} className="border-accent-indigo/25 bg-accent-indigo/10 text-indigo-200">
            {ws.name}
            <span className="font-mono text-[10px] text-slate-400">/{ws.slug}</span>
          </Badge>
        ))}
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title="No projects yet"
          description="Create your first project with a unique key (e.g., OPS) to start managing sprints and Kanban work items."
          action={
            <Button size="sm" onClick={() => setProjModal(true)}>
              <Plus className="h-3.5 w-3.5" /> Create project
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Card
              key={p._id}
              className="group cursor-pointer transition-all hover:border-accent-cyan/40"
              onClick={() => {
                setActiveProjectId(p._id);
                navigate('/board');
              }}
            >
              <div className="flex items-center justify-between">
                <Badge className="font-mono text-[11px] border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan">
                  {p.key}
                </Badge>
                <span className="font-mono text-[10px] uppercase text-slate-500">{p.status}</span>
              </div>
              <h3 className="mt-3 text-base font-semibold text-white group-hover:text-accent-cyan transition-colors">
                {p.name}
              </h3>
              <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                {p.description || 'No description provided.'}
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 font-mono text-[10px] text-slate-500">
                <span>branch: {p.defaultBranch}</span>
                <span>{p.nextIssueNumber - 1} issues</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={wsModal} onClose={() => setWsModal(false)} title="Create Workspace">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createWorkspace.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs text-slate-300">Name</label>
            <Input
              required
              placeholder="Platform Engineering"
              value={wsName}
              onChange={(e) => {
                setWsName(e.target.value);
                setWsSlug(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '')
                );
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Slug</label>
            <Input required value={wsSlug} onChange={(e) => setWsSlug(e.target.value)} />
          </div>
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setWsModal(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={createWorkspace.isPending}>
              Create
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={projModal} onClose={() => setProjModal(false)} title="Create Project">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createProject.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs text-slate-300">Workspace</label>
            <Select
              value={projWsId || workspaces[0]?._id || ''}
              onChange={(e) => setProjWsId(e.target.value)}
            >
              {workspaces.map((ws) => (
                <option key={ws._id} value={ws._id}>
                  {ws.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs text-slate-300">Project Name</label>
              <Input
                required
                placeholder="Core Platform"
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Key</label>
              <Input
                required
                maxLength={10}
                placeholder="OPS"
                value={projKey}
                onChange={(e) => setProjKey(e.target.value.toUpperCase())}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">Description</label>
            <Textarea
              placeholder="Short scope summary..."
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
            />
          </div>
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setProjModal(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={createProject.isPending}>
              Create Project
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
